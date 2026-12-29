import { promises as fs } from 'node:fs';
import path from 'node:path';
import { atomicWriteFile } from './fsutil';

/**
 * Storage under /data: small JSON files, written atomically, readable only by the server user.
 * File names are fixed in the code, never taken from the browser.
 */
export class DataStore {
  constructor(public readonly dir: string) {}

  async init(): Promise<void> {
    await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
    // Fail at start, not on the first save: a folder owned by someone else is the usual Docker mistake
    await fs.access(this.dir, fs.constants.W_OK | fs.constants.X_OK);
  }

  path(name: string): string {
    if (!/^[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)*$/i.test(name) || name.includes('..')) throw new Error(`invalid name: ${name}`);
    return path.join(this.dir, name);
  }

  async readJson<T>(name: string, fallback: T): Promise<T> {
    try {
      return JSON.parse(await fs.readFile(this.path(name), 'utf8')) as T;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return fallback;
      throw e;
    }
  }

  async writeJson(name: string, data: unknown): Promise<void> {
    const target = this.path(name);
    await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    await atomicWriteFile(target, JSON.stringify(data, null, 2) + '\n', { mode: 0o600, ignoreExistingMode: true });
  }

  async readText(name: string): Promise<string | null> {
    try { return await fs.readFile(this.path(name), "utf8"); } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }

  /** Write raw text, e.g. a private key (readable only by the server user). */
  async writeText(name: string, text: string): Promise<void> {
    const target = this.path(name);
    await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    await atomicWriteFile(target, text, { mode: 0o600, ignoreExistingMode: true });
  }

  /** Names in a subfolder (empty if it does not exist) */
  async listNames(name: string): Promise<string[]> {
    try { return await fs.readdir(this.path(name)); } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw e;
    }
  }

  async remove(name: string): Promise<void> {
    await fs.rm(this.path(name), { force: true, recursive: true });
  }
}
