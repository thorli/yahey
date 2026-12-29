import { queue } from '@hpe/core';
import type { DataStore } from './data-store';

export interface Draft {
  /** Editor configuration, opaque to the server */
  cfg: unknown;
  /** Hashes of the live files at the time of loading (null = the file did not exist) */
  baseHashes: Record<string, string | null>;
  savedAt: string;
}

/** Another browser window saved or removed the draft since this one loaded it */
export class DraftConflict extends Error { constructor() { super('The draft was changed in another window'); } }

/** The draft (quick save): exactly one, survives restarts and browser changes. */
export class DraftStore {
  private readonly inOrder = queue();
  constructor(private readonly data: DataStore) {}
  get(): Promise<Draft | null> { return this.data.readJson<Draft | null>('draft.json', null); }

  /** `expect` = the `savedAt` the caller last saw (null = no draft); undefined skips the check. Saves run one after another. */
  put(cfg: unknown, baseHashes: Record<string, string | null>, expect?: string | null): Promise<Draft> {
    return this.inOrder(async () => {
      if (expect !== undefined && ((await this.get())?.savedAt ?? null) !== expect) throw new DraftConflict();
      const d: Draft = { cfg, baseHashes, savedAt: new Date().toISOString() };
      await this.data.writeJson('draft.json', d);
      return d;
    });
  }
  /** `expect` as in put(): the window removes the draft only while it still knows the current one. Without it the draft is always removed. */
  clear(expect?: string | null): Promise<void> {
    return this.inOrder(async () => {
      if (expect !== undefined && ((await this.get())?.savedAt ?? null) !== expect) throw new DraftConflict();
      await this.data.remove('draft.json');
    });
  }
}
