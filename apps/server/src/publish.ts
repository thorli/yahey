import { CONFIG_FILES, comparableText, fileError, homepageProblem, isConfigFileName, isEmptyYaml, isYamlName, patchYaml, queue, readYaml } from '@hpe/core';
import type { ConfigFileName, ConfigStore, HomepageProblem, PatchIds } from '@hpe/core';
import type { BackupStore } from './backups';
import { sha256 } from './fsutil';
import { SILENT } from './log';
import type { Logger } from './log';

export interface PublishInput {
  /** per file: generated text (gen), the text the editor generated when reading it in (base) and the ids of the entries in both.
      `text` is a file that was edited by hand: written as it is, without a merge */
  files: Record<string, { gen: string; base?: string; ids?: PatchIds; text?: string }>;
  /** Hashes of the live files at load time (null = did not exist) */
  baseHashes: Record<string, string | null>;
  force?: boolean;
  label?: string;
}

export interface RestoreResult {
  restored: ConfigFileName[];
  /** Files that existed live but not in the backup: they were deleted */
  removed: ConfigFileName[];
  unchanged: ConfigFileName[];
  /** Id of the backup set that was created before restoring */
  safety: string;
  removedBackups: string[];
}

export interface PublishResult {
  written: Array<{ name: ConfigFileName; hash: string; text: string; preserved: boolean }>;
  unchanged: ConfigFileName[];
  backup: string | null;
  removedBackups: string[];
}

export class PublishConflict extends Error {
  constructor(readonly files: ConfigFileName[]) { super('The files were changed outside the editor'); }
}
export class PublishFailure extends Error {
  constructor(message: string, readonly file: string, readonly rolledBack: boolean) { super(message); }
}
export class PublishInputError extends Error {
  /** Set if homepage could not load the file: the interface has the text for it */
  constructor(message: string, public readonly file: string | undefined = undefined, public readonly problem: HomepageProblem | undefined = undefined) { super(message); }
}
export class BackupNotFound extends Error { constructor() { super('Backup not found'); } }


/** The core has no texts of its own, only the reason is needed here */
const reasonOf = (key: string, params?: Record<string, unknown>): string => String(params?.reason ?? (key === 'import.noGroups' ? 'no list of groups' : key));

/**
 * Publishing: check for conflicts, write only what changed (comments are kept), create a backup set beforehand,
 * roll back after a write error, then rotate.
 */
export class PublishService {
  private readonly inOrder = queue();
  constructor(private readonly backups: BackupStore, private readonly log: Logger = SILENT) {}

  private rotate(keep: number, place: string | undefined, made: string): Promise<string[]> {
    return this.backups.rotate(keep, place, made).catch((e: Error) => { this.log.warn(`old backups could not be deleted: ${e.message}`); return []; });
  }

  /** Only one operation at a time. `place` = the folder behind `store`, noted in the backup set */
  publish(store: ConfigStore, input: PublishInput, keep: number, place?: string): Promise<PublishResult> {
    return this.inOrder(() => this.run(store, input, keep, place));
  }

  /**
   * All files of the config folder known to the editor, with content. What the caller has already read (known)
   * is not fetched again, the rest in parallel (over SSH this saves round trips).
   */
  private async snapshot(store: ConfigStore, known?: ReadonlyMap<ConfigFileName, string | null>): Promise<Array<{ name: ConfigFileName; text: string }>> {
    const rows = await Promise.all(CONFIG_FILES.map(async (name) => {
      if (known?.has(name)) return { name, text: known.get(name) ?? null };
      const r = await store.read(name);
      return { name, text: r ? r.text : null };
    }));
    return rows.filter((r): r is { name: ConfigFileName; text: string } => r.text !== null);
  }

  /** Reset files to their previous state (null = did not exist, so delete). true if everything succeeded. */
  private async rollback(store: ConfigStore, names: ConfigFileName[], before: Map<ConfigFileName, string | null>): Promise<boolean> {
    let ok = true;
    for (const n of names) {
      try {
        const old = before.get(n);
        if (old === undefined) continue;
        if (((await store.read(n))?.text ?? null) === old) continue; // the failed write never touched it
        if (old === null) await store.remove(n); else await store.write(n, old);
      } catch (e) { ok = false; this.log.error(`${n} could not be put back: ${(e as Error).message}`); }
    }
    return ok;
  }

  /** Manual backup of the current live state (is not rotated) */
  manualBackup(store: ConfigStore, label?: string, place?: string) {
    return this.inOrder(async () => this.backups.create(await this.snapshot(store), 'manual', label, place));
  }

  /**
   * Bring the live files to the state of a backup, byte for byte. Beforehand a backup set of the
   * current state is created. Files the backup does not contain are deleted. On an error everything is rolled back.
   */
  restore(store: ConfigStore, id: string, keep: number, place?: string): Promise<RestoreResult> {
    return this.inOrder(() => this.runRestore(store, id, keep, place));
  }

  private async runRestore(store: ConfigStore, id: string, keep: number, place?: string): Promise<RestoreResult> {
    const target = await this.backups.read(id);
    if (!target) throw new BackupNotFound();
    const now = await this.snapshot(store);
    const before = new Map<ConfigFileName, string | null>(now.map((f) => [f.name, f.text]));
    const wanted = new Map<ConfigFileName, string>(target.files.filter((f) => isConfigFileName(f.name)).map((f) => [f.name as ConfigFileName, f.text]));
    const safety = await this.backups.create(now, 'restore', `before restoring ${id}`, place);

    const restored: ConfigFileName[] = []; const removed: ConfigFileName[] = []; const unchanged: ConfigFileName[] = [];
    const touched: ConfigFileName[] = [];
    let current: string | null = null;
    try {
      for (const [name, text] of wanted) {
        current = name;
        if (before.get(name) === text) { unchanged.push(name); continue; }
        if (!before.has(name)) before.set(name, null);
        touched.push(name);
        const info = await store.write(name, text);
        if (info.hash !== sha256(text)) throw new Error('Checksum mismatch after writing');
        restored.push(name);
      }
      for (const name of before.keys()) {
        if (wanted.has(name) || before.get(name) === null) continue;
        current = name;
        touched.push(name);
        await store.remove(name);
        removed.push(name);
      }
    } catch (e) {
      const rolledBack = await this.rollback(store, touched, before);
      throw new PublishFailure((e as Error).message, current ?? '?', rolledBack);
    }
    const removedBackups = await this.rotate(keep, place, safety.id); // the files are written, tidying up must not turn that into an error
    return { restored, removed, unchanged, safety: safety.id, removedBackups };
  }

  private async run(store: ConfigStore, input: PublishInput, keep: number, place?: string): Promise<PublishResult> {
    const names = Object.keys(input.files);
    for (const n of names) if (!isConfigFileName(n)) throw new PublishInputError(`Unknown file: ${n}`);
    const files = names as ConfigFileName[];

    const live = new Map<ConfigFileName, { hash: string; text: string } | null>();
    await Promise.all(files.map(async (n) => {
      const r = await store.read(n);
      live.set(n, r ? { hash: r.info.hash, text: r.text } : null);
    }));

    if (!input.force) {
      const conflicts = files.filter((n) => (live.get(n)?.hash ?? null) !== (input.baseHashes[n] ?? null));
      if (conflicts.length) throw new PublishConflict(conflicts);
    }

    const plan: Array<{ name: ConfigFileName; text: string; preserved: boolean }> = [];
    const unchanged: ConfigFileName[] = [];
    for (const n of files) {
      const { gen, base, ids, text: edited } = input.files[n];
      const cur = live.get(n) ?? null;
      let text = edited ?? gen; let preserved = edited !== undefined;
      /* nothing can be merged into a file that cannot be read: writing the generated one would throw away everything in it */
      const broken = edited === undefined && cur && isYamlName(n) && fileError(n, cur.text, reasonOf);
      if (broken) throw new PublishInputError(`${n} in the config folder cannot be read (${broken}). It was not overwritten. Repair it first, for example in the YAML view`);
      if (edited === undefined && cur && isYamlName(n) && base !== undefined) {
        const r = patchYaml(cur.text, base, gen, ids);
        text = r.text; preserved = r.preserved;
      }
      /* last line of defence: never write YAML that cannot be read back or that homepage fails on */
      if (isYamlName(n)) {
        try { readYaml(text); } catch (e) { throw new PublishInputError(`${n}: ${(e as Error).message}`); }
        const problem = homepageProblem(n, text);
        if (problem) throw new PublishInputError(`${n}: homepage could not load this file (${problem.code}${Object.values(problem.params).map((v) => `: ${v}`).join('')})`, n, problem);
      }
      const empty = isYamlName(n) ? isEmptyYaml(text) : !text.trim();
      const same = cur && edited !== undefined ? text === cur.text : cur ? comparableText(n, text) === comparableText(n, cur.text) : empty && !edited?.trim(); // comments typed by hand are content
      if (same) unchanged.push(n); else plan.push({ name: n, text, preserved });
    }
    if (!plan.length) return { written: [], unchanged, backup: null, removedBackups: [] };

    const meta = await this.backups.create(await this.snapshot(store, new Map([...live].map(([n, v]) => [n, v ? v.text : null]))), 'auto', input.label, place);

    const written: PublishResult['written'] = [];
    const done: ConfigFileName[] = [];
    for (const p of plan) {
      try {
        done.push(p.name); // before the write: if it fails halfway (connection lost after the rename), the file is rolled back too
        const info = await store.write(p.name, p.text);
        if (info.hash !== sha256(p.text)) throw new Error('Checksum mismatch after writing');
        written.push({ name: p.name, hash: info.hash, text: p.text, preserved: p.preserved });
      } catch (e) {
        const rolledBack = await this.rollback(store, done, new Map([...live].map(([n, v]) => [n, v ? v.text : null])));
        throw new PublishFailure((e as Error).message, p.name, rolledBack);
      }
    }
    const removedBackups = await this.rotate(keep, place, meta.id); // the files are written, tidying up must not turn that into an error
    return { written, unchanged, backup: meta.id, removedBackups };
  }
}
