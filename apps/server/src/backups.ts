import { isConfigFileName } from '@hpe/core';
import type { DataStore } from './data-store';
import { sha256 } from './fsutil';
import { SILENT } from './log';
import type { Logger } from './log';

export type BackupKind = 'auto' | 'manual' | 'restore';

export interface BackupMeta {
  id: string;
  createdAt: string;
  kind: BackupKind;
  label?: string;
  /** Config folder the files come from, see placeOf(); missing in sets of older versions */
  place?: string;
  files: Array<{ name: string; size: number; hash: string }>;
}

/** Manual sets are never rotated, so their number is limited */
export const MAX_MANUAL_BACKUPS = 50;
export class BackupLimit extends Error { constructor() { super(`Too many manual backups (at most ${MAX_MANUAL_BACKUPS}). Delete older ones.`); } }

/** The set is there, but its files cannot be trusted any more */
export class BackupDamaged extends Error { constructor(id: string, file: string) { super(`Backup ${id} is damaged: ${file} is missing or was changed`); } }

const ID = /^\d{8}-\d{6}-\d{3}$/;
export const isBackupId = (id: unknown): id is string => typeof id === 'string' && ID.test(id);

const makeId = (d: Date) => {
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}-${p(d.getUTCMilliseconds(), 3)}`;
};

/**
 * Backup sets under /data/backups/<id>/: the files of the config folder at the time of backup plus meta.json.
 * Automatic sets (before publishing/restoring) are rotated by count, manual ones never.
 */
export class BackupStore {
  constructor(private readonly data: DataStore, private readonly log: Logger = SILENT) {}
  private readonly reported = new Set<string>(); // the list is read often, one line per damaged set is enough

  async create(files: Array<{ name: string; text: string }>, kind: BackupKind, label?: string, place?: string): Promise<BackupMeta> {
    if (kind === 'manual' && (await this.list()).filter((m) => m.kind === 'manual').length >= MAX_MANUAL_BACKUPS) throw new BackupLimit();
    let when = Date.now();
    let id = makeId(new Date(when));
    // same millisecond: keep counting so that nothing is overwritten
    while ((await this.data.listNames(`backups/${id}`)).length) id = makeId(new Date(++when));
    const meta: BackupMeta = {
      id, createdAt: new Date(when).toISOString(), kind, ...(label ? { label: label.slice(0, 200) } : {}), ...(place ? { place } : {}),
      files: files.map((f) => ({ name: f.name, size: Buffer.byteLength(f.text), hash: sha256(f.text) })),
    };
    try {
      for (const f of files) await this.data.writeText(`backups/${id}/${f.name}`, f.text);
      await this.data.writeJson(`backups/${id}/meta.json`, meta); // last: a set without meta.json counts as incomplete
    } catch (e) {
      await this.data.remove(`backups/${id}`).catch(() => {}); // half a set is never listed or rotated, on a full disk it would stay for good
      throw e;
    }
    return meta;
  }

  /** newest first; incomplete sets are skipped */
  async list(): Promise<BackupMeta[]> {
    const out: BackupMeta[] = [];
    for (const id of await this.data.listNames('backups')) {
      if (!isBackupId(id)) continue;
      const m = await this.data.readJson<BackupMeta | null>(`backups/${id}/meta.json`, null).catch((e: Error) => { // one damaged set must not hide the others
        if (!this.reported.has(id)) this.log.warn({ err: e }, `backup ${id} is not listed, its meta.json cannot be read`);
        this.reported.add(id);
        return null;
      });
      if (m && m.id === id) out.push(m);
    }
    return out.sort((a, b) => (a.id < b.id ? 1 : -1));
  }

  async read(id: string): Promise<{ meta: BackupMeta; files: Array<{ name: string; text: string }> } | null> {
    if (!isBackupId(id)) return null;
    const meta = await this.data.readJson<BackupMeta | null>(`backups/${id}/meta.json`, null).catch(() => { throw new BackupDamaged(id, 'meta.json'); });
    if (!meta) return null;
    const files: Array<{ name: string; text: string }> = [];
    for (const f of meta.files) {
      if (!isConfigFileName(f.name)) continue;
      const text = await this.data.readText(`backups/${id}/${f.name}`);
      /* a set with a missing or altered file is not offered: restoring it would delete or damage the live file */
      if (text === null || sha256(text) !== f.hash) throw new BackupDamaged(id, f.name);
      files.push({ name: f.name, text });
    }
    return { meta, files };
  }

  async remove(id: string): Promise<boolean> {
    if (!isBackupId(id) || !(await this.data.listNames('backups')).includes(id)) return false;
    await this.data.remove(`backups/${id}`);
    return true;
  }

  /**
   * Delete the oldest automatic sets beyond `keep`. Returns the removed ids. Sets of another place stay.
   * `made` is the set just created: it counts as the newest even if the clock was wrong.
   */
  async rotate(keep: number, place?: string, made?: string): Promise<string[]> {
    const auto = (await this.list()).filter((m) => m.kind !== 'manual' && m.id !== made && (!m.place || !place || m.place === place));
    const drop = auto.slice(Math.max(0, keep - (made ? 1 : 0)));
    for (const m of drop) await this.data.remove(`backups/${m.id}`);
    return drop.map((m) => m.id);
  }
}
