import { queue } from '@hpe/core';
import type { DataStore } from './data-store';
import { fetchText } from './catalog-update';
import type { FetchLike } from './catalog-update';
import { SILENT } from './log';
import type { Logger } from './log';

/* Whether there is a newer YAHEY!: one anonymous request to GitHub, on its own only after the user agreed.
   The browser compares the versions; nothing is ever installed. */

/* The list instead of /latest: whoever skipped versions wants to read their notes too. */
const FEED = 'https://api.github.com/repos/thorli/yahey/releases?per_page=30';
const FILE = 'release.json';
const DAY = 24 * 3600 * 1000;
const HOUR = 3600 * 1000;

export interface Release { version: string; notes: string }
/** Without autoCheck the user was not asked yet */
interface Stored { autoCheck?: boolean; checkedAt?: string; releases?: Release[] }
export interface ReleaseView { autoCheck: boolean | null; checkedAt: string | null; /** the last attempt got no usable answer */ failed: boolean; releases: Release[] }

/** What counts as a release: a plain version number, published, with image files (without them `latest` stayed on the old one). */
export function parseReleases(text: string): Release[] {
  const list: unknown = JSON.parse(text);
  if (!Array.isArray(list)) throw new Error('unexpected answer');
  return list.flatMap((r): Release[] => {
    const version = /^v?(\d{1,5}\.\d{1,5}\.\d{1,5})$/.exec(typeof r?.tag_name === 'string' ? r.tag_name : '')?.[1];
    if (!version || r.draft !== false || r.prerelease !== false || typeof r.body !== 'string' || !Array.isArray(r.assets) || !r.assets.length) return [];
    return [{ version, notes: r.body.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, 20000) }];
  });
}

export class ReleaseCheck {
  private running: Promise<void> | null = null;
  private failedAt: number | null = null;
  private readonly turn = queue();

  constructor(private readonly data: DataStore, private readonly fetchImpl: FetchLike = fetch as unknown as FetchLike, private readonly log: Logger = SILENT) {}

  private stored = () => this.data.readJson<Stored>(FILE, {});
  /** Two changes at the same time would otherwise lose one of them. */
  private change = (c: Stored) => this.turn(async () => this.data.writeJson(FILE, { ...(await this.stored()), ...c }));

  /** The state; asks GitHub first if that is switched on and due. After a failure not again for an hour: the limit there counts for the whole network. */
  async view(): Promise<ReleaseView> {
    const s = await this.stored();
    const age = Date.now() - Date.parse(s.checkedAt ?? '');
    const fresh = age >= 0 && age < DAY; // a time in the future comes from a wrong clock
    if (s.autoCheck && !fresh && !(this.failedAt !== null && Date.now() - this.failedAt < HOUR)) await this.ask();
    return this.current();
  }

  /** Asks GitHub now, whether switched on or not. */
  async check(): Promise<ReleaseView> {
    await this.ask();
    return this.current();
  }

  async setAutoCheck(on: boolean): Promise<ReleaseView> {
    await this.change({ autoCheck: on });
    return this.view();
  }

  private async current(): Promise<ReleaseView> {
    const s = await this.stored();
    return { autoCheck: s.autoCheck ?? null, checkedAt: s.checkedAt ?? null, failed: this.failedAt !== null, releases: s.releases ?? [] };
  }

  /** Calls at the same time share one request. */
  private ask(): Promise<void> {
    return (this.running ??= this.request().finally(() => { this.running = null; }));
  }

  private async request(): Promise<void> {
    let releases: Release[];
    try { releases = parseReleases(await fetchText(this.fetchImpl, FEED, undefined, { Accept: 'application/vnd.github+json', 'User-Agent': 'yahey' })); }
    catch (e) { // shown in the help menu, what was stored stays
      // The text of a parse error quotes the answer, which does not belong in the log
      if (this.failedAt === null) this.log.warn(`check for a new YAHEY! version failed: ${e instanceof SyntaxError ? 'unexpected answer' : (e as Error).message}`);
      this.failedAt = Date.now();
      return;
    }
    await this.change({ checkedAt: new Date().toISOString(), releases });
    this.failedAt = null;
  }
}
