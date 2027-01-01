import { BUILT_IN_CATALOG_REF, DOCS_BASE, DOCS_BASE_INFO, builtInCatalog, builtInInfoWidgets, changeId, docHtmlToMarkdown, mergeDocs, newerThan, parseInfoDoc, parseServiceDoc, queue } from '@hpe/core';
import type { CatalogChange, CatalogEntry, InfoDoc, InfoWidgetEntry, OptionInfo, ServiceDoc } from '@hpe/core';
import type { DataStore } from './data-store';
import { SILENT } from './log';
import type { Logger } from './log';

/* Brings the widget catalog up to date from the homepage docs. The catalog data comes from gethomepage.dev only;
   the number of the newest homepage release is one anonymous request to GitHub, as the docs site itself makes. */

const SITEMAP = 'https://gethomepage.dev/sitemap.xml';
const PAGE = /<loc>(https:\/\/gethomepage\.dev\/widgets\/(services|info)\/([a-z0-9][a-z0-9-]{0,60})\/)<\/loc>/g;
const LATEST = 'https://api.github.com/repos/gethomepage/homepage/releases/latest';
const FILE = 'catalog.json';
const WEEK = 7 * 24 * 3600 * 1000;
const HOUR = 3600 * 1000;
const MAX_PAGES = 400;
const MAX_BYTES = 2 * 1024 * 1024;
/* What an overlay holds. One stored by an older version knows nothing of values, and would hide those built in. */
const FORMAT = 2;

export interface CatalogOverlay { format: number; baseRef: string | null; ref: string | null; date: string; entries: CatalogEntry[]; info: InfoWidgetEntry[]; changes: CatalogChange[]; noFields: number }
interface Stored { overlay?: CatalogOverlay; latest?: { ref: string; checkedAt: string }; autoCheck?: boolean }
export interface CatalogView {
  builtIn: string | null;
  overlay: CatalogOverlay | null;
  latest: { ref: string; checkedAt: string } | null;
  autoCheck: boolean;
  /** homepage has a release newer than the catalog in use */
  updateAvailable: boolean;
}
/** `taken`: ids of changes that are in the catalog in use already */
export interface CatalogPreview { ref: string | null; changes: CatalogChange[]; taken: string[]; noFields: number; pages: number; unchanged: number }
export type FetchLike = (url: string, init?: { signal?: AbortSignal; headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

/** Reads a page as text, within 15 seconds and up to MAX_BYTES. */
export async function fetchText(fetchImpl: FetchLike, url: string, signal?: AbortSignal, headers?: Record<string, string>): Promise<string> {
  const res = await fetchImpl(url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000), headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error('response too large');
  return text;
}

export class CatalogError extends Error {
  constructor(public readonly code: 'unreachable' | 'incomplete' | 'layout' | 'no-preview' | 'unknown', message: string, public readonly failed = 0, public readonly total = 0) { super(message); }
}

/* The docs are foreign text: keep only what has the shape of a catalog entry, and keep it short. */
const KEY = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,59}$/;
const clip = (s: string, n: number) => s.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').slice(0, n);
const cleanPairs = (f: Array<[string, string]>) => f.filter(([k]) => KEY.test(k)).slice(0, 60).map(([k, v]): [string, string] => [k, clip(v, 300)]);
const cleanOpts = (opts: Record<string, OptionInfo>): Record<string, OptionInfo> => Object.fromEntries(Object.entries(opts).filter(([k]) => KEY.test(k)).slice(0, 80).map(([k, o]) => {
  const v = o.v?.filter((x) => x.length <= 60).slice(0, 60);
  return [k, { ...o, ...(v ? { v } : {}), ...(o.e ? { e: clip(o.e, 300) } : {}) }];
}));
const cleanInfo = (d: InfoDoc | null): InfoDoc | null => (d && KEY.test(d.type) ? { ...d, raw: '', title: clip(d.title, 80).trim() || d.type, fields: cleanPairs(d.fields), opts: cleanOpts(d.opts) } : null);
function cleanDoc(d: ServiceDoc): ServiceDoc | null {
  if (!d.type || !KEY.test(d.type)) return null;
  return {
    ...d, raw: '', title: clip(d.title, 80).trim() || d.type,
    f: cleanPairs(d.f), opts: cleanOpts(d.opts),
    allowed: d.allowed ? d.allowed.filter((a) => typeof a === 'string' && KEY.test(a)).slice(0, 80) : null,
    b: clip(d.b, 4000),
  };
}

interface Pending { delta: ReturnType<typeof mergeDocs>; ref: string | null }
/* What the docs no longer name is only a remark, it does not make a change a new one */
const same = (a: CatalogChange, b: CatalogChange) => JSON.stringify([a.kind, a.keys, a.fields, a.values]) === JSON.stringify([b.kind, b.keys, b.fields, b.values]);
const takenOf = (overlay: CatalogOverlay | undefined, changes: CatalogChange[]) =>
  changes.filter((c) => overlay?.changes.some((x) => changeId(x) === changeId(c) && same(x, c))).map(changeId);

export class CatalogUpdater {
  private pending: Pending | null = null;
  /** The same for single widgets, by changeId(): several forms can compare at the same time */
  private readonly pendingOne = new Map<string, Pending>();
  /** The overlay before the last apply(), for undo() */
  private before: { applied: string; overlay: CatalogOverlay | undefined } | null = null;
  /** When the weekly check last failed, null after a success */
  private failedAt: number | null = null;
  private readonly turn = queue();

  constructor(private readonly data: DataStore, private readonly fetchImpl: FetchLike = fetch as unknown as FetchLike, private readonly log: Logger = SILENT) {}

  private async stored(): Promise<Stored> {
    const s = await this.data.readJson<Stored>(FILE, {});
    // A release with a newer built-in catalog replaces what was loaded for the older one
    if (s.overlay && (s.overlay.baseRef !== BUILT_IN_CATALOG_REF || s.overlay.format !== FORMAT)) delete s.overlay;
    return s;
  }

  /** Two changes at the same time would otherwise lose one of them. */
  private change(fn: (s: Stored) => Stored): Promise<void> {
    return this.turn(async () => this.data.writeJson(FILE, fn(await this.stored())));
  }

  private get(url: string, signal?: AbortSignal, headers?: Record<string, string>): Promise<string> {
    return fetchText(this.fetchImpl, url, signal, headers);
  }

  /** The state; asks GitHub first if that is switched on and due. After a failure not again for an hour: the page waits for the answer. */
  async view(): Promise<CatalogView> {
    let s = await this.stored();
    if (s.autoCheck && (!s.latest || Date.now() - Date.parse(s.latest.checkedAt) > WEEK) && !(this.failedAt !== null && Date.now() - this.failedAt < HOUR)) {
      try { await this.checkLatest(); s = await this.stored(); }
      catch (e) { // shown as "not checked", the editor works without it
        if (this.failedAt === null) this.log.warn(`check for a new version failed: ${(e as Error).message}`);
        this.failedAt = Date.now();
      }
    }
    const current = s.overlay?.ref ?? BUILT_IN_CATALOG_REF;
    return { builtIn: BUILT_IN_CATALOG_REF, overlay: s.overlay ?? null, latest: s.latest ?? null, autoCheck: !!s.autoCheck, updateAvailable: !!s.latest && newerThan(s.latest.ref, current) };
  }

  /** Asks GitHub for the number of the newest homepage release. */
  async checkLatest(): Promise<CatalogView> {
    let ref: unknown;
    try { ref = JSON.parse(await this.get(LATEST, undefined, { Accept: 'application/vnd.github+json', 'User-Agent': 'yahey' })).tag_name; }
    catch (e) { throw new CatalogError('unreachable', `GitHub: ${(e as Error).message}`); }
    if (typeof ref !== 'string' || !/^v?\d+\.\d+\.\d+[\w.-]{0,20}$/.test(ref)) throw new CatalogError('unreachable', 'GitHub: unexpected answer');
    const latest = { ref, checkedAt: new Date().toISOString() };
    await this.change((s) => ({ ...s, latest }));
    this.failedAt = null;
    this.log.debug(`newest homepage release: ${ref}`);
    return this.view();
  }

  async setAutoCheck(on: boolean): Promise<CatalogView> {
    await this.change((s) => ({ ...s, autoCheck: on }));
    return this.view();
  }

  /** Reads the docs and works out what they add. Changes nothing yet: apply() does. */
  async fetchDocs(onProgress: (done: number, total: number, name: string) => void, signal?: AbortSignal): Promise<CatalogPreview> {
    this.pending = null;
    let sitemap: string;
    try { sitemap = await this.get(SITEMAP, signal); } catch (e) { throw new CatalogError('unreachable', `gethomepage.dev: ${(e as Error).message}`); }
    const pages = [...sitemap.matchAll(PAGE)].map((m) => ({ url: m[1], info: m[2] === 'info', slug: m[3] })).slice(0, MAX_PAGES);
    const base = builtInCatalog(), baseInfo = builtInInfoWidgets();
    if (pages.filter((p) => !p.info).length < base.length * 0.8) throw new CatalogError('layout', `sitemap lists ${pages.length} widget pages`);

    const docs: ServiceDoc[] = [], infoDocs: InfoDoc[] = [];
    let done = 0, failed = 0, next = 0;
    const one = async (p: { url: string; info: boolean; slug: string }) => {
      for (let attempt = 0; ; attempt++) {
        try {
          const md = docHtmlToMarkdown(await this.get(p.url, signal));
          if (p.info) { const doc = md && cleanInfo(parseInfoDoc(p.slug, md)); if (doc) infoDocs.push(doc); }
          else { const doc = md && cleanDoc(parseServiceDoc(p.slug, md)); if (doc) docs.push(doc); }
          return;
        } catch (e) {
          if (signal?.aborted) throw e;
          if (attempt === 1) { failed++; this.log.debug(`page ${p.slug} did not answer: ${(e as Error).message}`); return; }
        }
      }
    };
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (next < pages.length) {
        const p = pages[next++];
        await one(p);
        onProgress(++done, pages.length, p.slug);
      }
    }));
    signal?.throwIfAborted();
    if (failed) throw new CatalogError('incomplete', `${failed} of ${pages.length} pages did not answer`, failed, pages.length);

    docs.sort((a, b) => a.slug.localeCompare(b.slug));
    const delta = mergeDocs(base, docs, DOCS_BASE, baseInfo, infoDocs.sort((a, b) => a.slug.localeCompare(b.slug)), DOCS_BASE_INFO);
    // The pages answered, but hardly any could be read: the site's layout changed. Better nothing than half a catalog.
    if (delta.pages < base.length * 0.8) throw new CatalogError('layout', `only ${delta.pages} of ${pages.length} pages could be read`);
    const s = await this.stored();
    const latest = s.latest?.ref ?? null;
    const ref = latest && newerThan(latest, BUILT_IN_CATALOG_REF) ? latest : null;
    this.pending = { delta, ref };
    return { ref, changes: delta.changes, taken: takenOf(s.overlay, delta.changes), noFields: delta.noFields, pages: delta.pages, unchanged: base.length + baseInfo.length - delta.changes.filter((c) => c.kind === 'changed').length };
  }

  /** Reads the docs page of one widget the catalog knows. Changes nothing yet. */
  async fetchOne(type: string, info: boolean): Promise<Pick<CatalogPreview, 'changes' | 'taken'>> {
    const id = changeId({ t: type, info: info || undefined });
    this.pendingOne.delete(id);
    const { overlay } = await this.stored();
    const slug = info ? [...(overlay?.info ?? []), ...builtInInfoWidgets()].find((w) => w.type === type)?.doc
      : [...(overlay?.entries ?? []), ...builtInCatalog()].find((w) => w.t === type && !w.d)?.s;
    const builtIn = info ? builtInInfoWidgets().some((w) => w.type === type) : builtInCatalog().some((w) => w.t === type);
    if (!slug || (builtIn && !Object.hasOwn(info ? DOCS_BASE_INFO : DOCS_BASE, type))) throw new CatalogError('unknown', `no docs page known for ${type}`);
    let html: string;
    try { html = await this.get(`https://gethomepage.dev/widgets/${info ? 'info' : 'services'}/${slug}/`); }
    catch (e) { throw new CatalogError('unreachable', `gethomepage.dev, page ${slug}: ${(e as Error).message}`); }
    const md = docHtmlToMarkdown(html);
    const doc = md && !info ? cleanDoc(parseServiceDoc(slug, md)) : null, infoDoc = md && info ? cleanInfo(parseInfoDoc(slug, md)) : null;
    if ((doc ?? infoDoc)?.type !== type) throw new CatalogError('layout', `page ${slug} could not be read`);
    const delta = mergeDocs(builtInCatalog(), doc ? [doc] : [], DOCS_BASE, builtInInfoWidgets(), infoDoc ? [infoDoc] : [], DOCS_BASE_INFO);
    this.pendingOne.set(id, { delta, ref: null });
    return { changes: delta.changes, taken: takenOf(overlay, delta.changes) };
  }

  /** Takes over what fetchDocs found (or fetchOne, with `one`): the changes with these ids, without ids all. What was taken before stays. */
  async apply(ids?: string[], one = false): Promise<CatalogView> {
    const p = one ? this.pendingOne.get(ids?.[0] ?? '') : this.pending;
    const known = new Set(p?.delta.changes.map(changeId));
    if (!p || ids?.some((id) => !known.has(id))) throw new CatalogError('no-preview', 'read the docs first');
    if (one) this.pendingOne.delete(ids![0]); else this.pending = null;
    const pick = new Set(ids ?? known);
    const lay = <T>(was: T[] | undefined, now: T[], id: (x: T) => string) => { const add = now.filter((x) => pick.has(id(x))); return [...(was ?? []).filter((x) => !add.some((a) => id(a) === id(x))), ...add]; };
    const date = new Date().toISOString();
    let old: CatalogOverlay | undefined;
    await this.change((s) => {
      old = s.overlay;
      const overlay: CatalogOverlay = {
        format: FORMAT, baseRef: BUILT_IN_CATALOG_REF, ref: old?.ref ?? null, date,
        entries: lay(old?.entries, p.delta.entries, (e) => e.t),
        info: lay(old?.info, p.delta.info, (e) => changeId({ t: e.type, info: true })),
        changes: lay(old?.changes, p.delta.changes, changeId),
        noFields: one ? old?.noFields ?? 0 : p.delta.noFields,
      };
      // The catalog is on the new version once nothing of it is left open
      if (!one && takenOf(overlay, p.delta.changes).length === known.size) overlay.ref = p.ref;
      return { ...s, overlay };
    });
    this.before = { applied: date, overlay: old };
    this.log.info(`catalogue updated, ${pick.size} changes`);
    return this.view();
  }

  /** Takes the last apply() back, unless the catalog changed since. `applied` = date of the overlay that apply() returned. */
  async undo(applied: string): Promise<CatalogView> {
    await this.change((s) => {
      const b = this.before;
      if (!b || b.applied !== applied || s.overlay?.date !== applied) throw new CatalogError('no-preview', 'nothing to undo');
      this.before = null;
      return { ...s, overlay: b.overlay };
    });
    this.log.info('last catalogue update undone');
    return this.view();
  }

  /** Back to the built-in catalog. */
  async reset(): Promise<CatalogView> {
    await this.change((s) => ({ ...s, overlay: undefined }));
    this.log.info('catalogue reset to the built-in one');
    return this.view();
  }
}
