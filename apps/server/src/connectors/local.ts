import { randomBytes } from 'node:crypto';
import { promises as fs, constants } from 'node:fs';
import path from 'node:path';
import { CONFIG_FILES, HOMEPAGE_LOG, isConfigFileName, isImageName } from '@hpe/core';
import type { ConfigFileName, ConfigStore, ConnectionTestResult, DirEntry, FileInfo } from '@hpe/core';
import { accessLost, atomicWriteFile, isInside, sha256 } from '../fsutil';
import { SILENT } from '../log';
import type { Logger } from '../log';

export class ConnectorError extends Error {
  constructor(public readonly code: 'FORBIDDEN' | 'NOT_FOUND' | 'BAD_NAME' | 'IO' | 'CONNECT' | 'AUTH' | 'HOSTKEY', message: string) {
    super(message);
  }
}

/** Name the file, not "internal error" */
const ioError = (name: string, e: unknown): ConnectorError => {
  const code = (e as NodeJS.ErrnoException).code;
  return new ConnectorError(code === 'EACCES' || code === 'EPERM' || code === 'EROFS' ? 'FORBIDDEN' : 'IO', `${name}: ${code ?? (e as Error).message}`);
};

const folderError = (dir: string, e: unknown): ConnectorError =>
  ((e as NodeJS.ErrnoException).code === 'ENOENT' ? new ConnectorError('NOT_FOUND', `Folder not found: ${dir}`) : ioError(dir, e));

/** Text of a file. Another encoding is refused: read as UTF-8 its umlauts would be lost, and publishing would write that back. */
export const textOf = (name: string, buf: Uint8Array): string => {
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buf); }
  catch { throw new ConnectorError('IO', `${name} is not saved as UTF-8. Save it as UTF-8 in a text editor, then try again.`); }
};

/**
 * Access to a folder in the server's file system (e.g. a homepage config folder mounted into the
 * container). Only the known file names are touched.
 */
export class LocalStore implements ConfigStore {
  /**
   * @param root        config folder
   * @param browseRoots folders below which the folder picker may search (empty = only `root` itself)
   */
  constructor(private readonly root: string, private readonly browseRoots: string[] = [], private readonly log: Logger = SILENT) {}

  private async realRoot(dir = this.root): Promise<string> {
    try {
      return await fs.realpath(dir);
    } catch (e) {
      throw folderError(dir, e);
    }
  }

  /** Allowed areas that exist */
  private async realRoots(): Promise<string[]> {
    const roots: string[] = [];
    for (const r of this.browseRoots.length ? this.browseRoots : [this.root]) {
      try { roots.push(await fs.realpath(r)); } catch { /* skip a missing root */ }
    }
    return roots;
  }

  /** Path of the file; follows symlinks, but only within the config folder. */
  private async resolve(name: string): Promise<{ target: string; exists: boolean }> {
    if (!isConfigFileName(name)) throw new ConnectorError('BAD_NAME', `File name not allowed: ${name}`);
    return this.locate(await this.realRoot(), name);
  }

  private async locate(root: string, name: string): Promise<{ target: string; exists: boolean }> {
    const file = path.join(root, name);
    try {
      const real = await fs.realpath(file);
      if (!isInside(root, real)) throw new ConnectorError('FORBIDDEN', `${name} points to a file outside the folder`);
      return { target: real, exists: true };
    } catch (e) {
      if (e instanceof ConnectorError) throw e;
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw new ConnectorError('IO', String((e as Error).message));
      // A link whose target is missing here may work in homepage's container: writing would replace it
      if (await fs.lstat(file).then((st) => st.isSymbolicLink(), () => false)) throw new ConnectorError('FORBIDDEN', `${name} is a link to a file that cannot be reached`);
      return { target: file, exists: false };
    }
  }

  private info(name: ConfigFileName, st: { size: number; mtimeMs: number }, hash: string): FileInfo {
    return { name, size: st.size, mtimeMs: Math.round(st.mtimeMs), hash };
  }

  async read(name: ConfigFileName): Promise<{ info: FileInfo; text: string } | null> {
    const { target, exists } = await this.resolve(name);
    if (!exists) return null;
    try {
      const [buf, st] = await Promise.all([fs.readFile(target), fs.stat(target)]);
      this.log.debug(`read ${name}`);
      return { info: this.info(name, st, sha256(buf)), text: textOf(name, buf) };
    } catch (e) {
      if (e instanceof ConnectorError) throw e;
      throw ioError(name, e);
    }
  }

  async write(name: ConfigFileName, text: string): Promise<FileInfo> {
    const { target } = await this.resolve(name);
    if (!(await atomicWriteFile(target, text))) this.log.warn(accessLost(name));
    this.log.debug(`wrote ${name}`);
    const r = await this.read(name);
    if (!r) throw new ConnectorError('IO', `${name} cannot be read after writing`);
    return r.info;
  }

  async remove(name: ConfigFileName): Promise<boolean> {
    const { exists } = await this.resolve(name);
    if (!exists) return false;
    await fs.unlink(path.join(await this.realRoot(), name)); // the entry itself, even if it is a symlink
    this.log.debug(`deleted ${name}`);
    return true;
  }

  async readLogTail(max: number): Promise<string | null> {
    const { target, exists } = await this.locate(await this.realRoot(), HOMEPAGE_LOG);
    if (!exists) return null;
    try {
      const st = await fs.stat(target);
      if (!st.isFile()) return null; // opening a pipe would wait forever
      const file = await fs.open(target, 'r');
      try {
        const buf = Buffer.alloc(Math.min(st.size, max));
        const { bytesRead } = await file.read(buf, 0, buf.length, st.size - buf.length);
        return buf.toString('utf8', 0, bytesRead);
      } finally { await file.close(); }
    } catch (e) { throw ioError(HOMEPAGE_LOG, e); }
  }

  /* ---- Pictures ---- */

  private async imageRoot(dir: string): Promise<string> {
    const root = await this.realRoot(dir);
    if (!(await this.realRoots()).some((r) => isInside(r, root))) throw new ConnectorError('FORBIDDEN', 'The folder is outside the allowed areas');
    return root;
  }

  async listImages(dir: string): Promise<string[]> {
    const root = await this.imageRoot(dir);
    try { return (await fs.readdir(root, { withFileTypes: true })).filter((e) => e.isFile() && isImageName(e.name)).map((e) => e.name).sort((a, b) => a.localeCompare(b)); }
    catch (e) { throw ioError(dir, e); }
  }

  async readImage(dir: string, name: string): Promise<Buffer | null> {
    const { target, exists } = await this.locate(await this.imageRoot(dir), name);
    if (!exists) return null;
    try { return await fs.readFile(target); } catch (e) { throw ioError(name, e); }
  }

  async writeImage(dir: string, name: string, data: Uint8Array, overwrite: boolean): Promise<boolean> {
    const { target, exists } = await this.locate(await this.imageRoot(dir), name);
    if (exists && !overwrite) return false;
    try { if (!(await atomicWriteFile(target, Buffer.from(data)))) this.log.warn(accessLost(name)); } catch (e) { throw ioError(name, e); }
    return true;
  }

  async removeImage(dir: string, name: string): Promise<boolean> {
    const root = await this.imageRoot(dir);
    if (!(await this.locate(root, name)).exists) return false;
    try { await fs.unlink(path.join(root, name)); } catch (e) { throw ioError(name, e); } // the entry itself, even if it is a symlink
    return true;
  }

  async test(): Promise<ConnectionTestResult> {
    const checks: ConnectionTestResult['checks'] = [];
    const push = (id: ConnectionTestResult['checks'][number]['id'], ok: boolean, detail?: string) => checks.push({ id, ok, detail });
    let root: string;
    try {
      root = await this.realRoot();
      const st = await fs.stat(root);
      if (!st.isDirectory()) { push('exists', false, 'not a folder'); return { ok: false, checks, files: [] }; }
      push('exists', true, root);
    } catch (e) {
      push('exists', false, (e as Error).message);
      return { ok: false, checks, files: [] };
    }

    try { await fs.access(root, constants.R_OK); push('readable', true); }
    catch { push('readable', false); return { ok: false, checks, files: [] }; }

    // Write probe: create a file and delete it again
    const probe = path.join(root, `.hpe-probe-${randomBytes(4).toString('hex')}`);
    try {
      await fs.writeFile(probe, 'probe');
      push('writable', true);
    } catch (e) {
      push('writable', false, (e as NodeJS.ErrnoException).code);
      return { ok: false, checks, files: await this.safeNames() };
    }
    // Replace: atomically rewrite an existing file with unchanged content. Fails with single-file mounts.
    try {
      const names = await this.safeNames();
      if (names.length) {
        /* the raw bytes, so a file that is not UTF-8 comes back exactly as it was */
        const { target } = await this.resolve(names[0]);
        if (!(await atomicWriteFile(target, await fs.readFile(target)))) this.log.warn(accessLost(names[0]));
        push('replace', true, names[0]);
      } else {
        const probe2 = probe + '2';
        await fs.rename(probe, probe2);
        await fs.rm(probe2, { force: true });
        push('replace', true);
      }
    } catch (e) {
      push('replace', false, (e as NodeJS.ErrnoException).code || (e as Error).message);
    } finally {
      await fs.rm(probe, { force: true }).catch(() => {});
    }
    const files = await this.safeNames();
    push('files', files.length > 0, String(files.length));
    return { ok: checks.every((c) => c.ok), checks, files };
  }

  /** The files that exist, readable or not */
  private async safeNames(): Promise<ConfigFileName[]> {
    const there = await Promise.all(CONFIG_FILES.map((n) => this.resolve(n).then((r) => r.exists, () => false)));
    return CONFIG_FILES.filter((_, i) => there[i]);
  }

  /** Show subfolders, but only below the allowed roots. Without a path: the roots themselves. */
  async listDir(p: string): Promise<DirEntry[]> {
    const roots = await this.realRoots();
    const looks = async (dir: string) => {
      for (const n of ['services.yaml', 'settings.yaml', 'widgets.yaml']) {
        try { await fs.access(path.join(dir, n)); return true; } catch { /* try the next name */ }
      }
      return false;
    };
    if (!p) return Promise.all(roots.map(async (r) => ({ name: r, path: r, looksLikeConfig: await looks(r) })));

    let real: string;
    try { real = await fs.realpath(p); } catch (e) { throw folderError(p, e); }
    if (!roots.some((r) => isInside(r, real))) throw new ConnectorError('FORBIDDEN', 'The folder is outside the allowed areas');

    const entries = await fs.readdir(real, { withFileTypes: true }).catch((e) => { throw folderError(p, e); });
    const dirs = entries.filter((e) => e.isDirectory() && !e.name.startsWith('.')).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 500);
    return Promise.all(dirs.map(async (d) => {
      const full = path.join(real, d.name);
      return { name: d.name, path: full, looksLikeConfig: await looks(full) };
    }));
  }
}

