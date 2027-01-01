import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BUILT_IN_CATALOG_REF, DOCS_BASE, builtInCatalog, newerThan } from '@hpe/core';
import { CatalogUpdater } from '../src/catalog-update';
import type { FetchLike } from '../src/catalog-update';
import { authed, get, json, make, post, setup, useTempEnv } from './helpers/app';

const env = useTempEnv();
afterEach(() => { vi.useRealTimers(); });

/* A stand-in for gethomepage.dev: one page per built-in widget, saying what the docs said when the catalog was built. */
const pageOf = (title: string, type: string, keys: string[], allowed: string[] | null) => `<html><body><article class="md-content__inner">
<h1 id="x">${title}</h1>${allowed ? `<p>Allowed fields: <code>${JSON.stringify(allowed).replace(/"/g, '&quot;')}</code>.</p>` : ''}
<div class="language-yaml highlight"><pre><span></span><code><span>widget:\n</span><span>  type: ${type}\n</span>${keys.map((k) => `<span>  ${k}: value\n</span>`).join('')}</code></pre></div>
</article></body></html>`;

function site(over: { extra?: Record<string, string>; info?: Record<string, string>; broken?: string[]; empty?: boolean; latest?: string } = {}) {
  const pages: Record<string, string> = {};
  for (const w of builtInCatalog()) if (DOCS_BASE[w.t] && !w.d) pages[w.s] = pageOf(w.n, w.t, DOCS_BASE[w.t][0], DOCS_BASE[w.t][1]);
  Object.assign(pages, over.extra);
  const slugs = [...Object.keys(pages).map((s) => `services/${s}`), ...Object.keys(over.info ?? {}).map((s) => `info/${s}`)];
  const calls: string[] = [];
  const fetch: FetchLike = async (url) => {
    calls.push(url);
    const ok = (text: string) => ({ ok: true, status: 200, text: async () => text });
    if (url === 'https://api.github.com/repos/gethomepage/homepage/releases/latest') return ok(JSON.stringify({ tag_name: over.latest ?? 'v99.1.0' }));
    if (url === 'https://gethomepage.dev/sitemap.xml') return ok(slugs.map((s) => `<url><loc>https://gethomepage.dev/widgets/${s}/</loc></url>`).join('') + '<url><loc>https://gethomepage.dev/configs/</loc></url>');
    const slug = url.match(/^https:\/\/gethomepage\.dev\/widgets\/services\/([a-z0-9-]+)\/$/)?.[1];
    const info = url.match(/^https:\/\/gethomepage\.dev\/widgets\/info\/([a-z0-9-]+)\/$/)?.[1];
    if (info) return ok(over.info![info]);
    if (!slug || over.broken?.includes(slug)) return { ok: false, status: 503, text: async () => '' };
    return ok(over.empty ? '<html><body><main>new layout</main></body></html>' : pages[slug]);
  };
  return { fetch, calls };
}

async function start(over: Parameters<typeof site>[0] = {}) {
  const web = site(over);
  const m = await make(env, {}, { fetch: web.fetch });
  const s = await setup(m.app);
  return { ...m, s, web };
}
const lines = (body: string) => body.trim().split('\n').map((l) => JSON.parse(l));
const fetchDocs = async (app: any, s: any) => lines((await app.inject({ method: 'POST', url: '/api/catalog/fetch', headers: authed(s) })).body);

const NEW = { brandnew: pageOf('Brand New', 'brandnew', ['url', 'key'], ['one', 'two']) };
const sonarrMore = () => ({ sonarr: pageOf('Sonarr', 'sonarr', [...DOCS_BASE.sonarr[0], 'freshOption'], [...DOCS_BASE.sonarr[1]!, 'freshField']) });

describe('catalog update', () => {
  it('needs a login, changes also the CSRF token', async () => {
    const { app, s } = await start();
    expect((await app.inject({ url: '/api/catalog' })).statusCode).toBe(401);
    for (const [method, url] of [['POST', '/api/catalog/check'], ['POST', '/api/catalog/fetch'], ['POST', '/api/catalog/apply'], ['POST', '/api/catalog/undo'], ['POST', '/api/catalog/fetch-one'], ['DELETE', '/api/catalog']] as const) {
      expect((await app.inject({ method, url })).statusCode, url).toBe(401);
      expect((await app.inject({ method, url, headers: { cookie: s.cookie } })).statusCode, `${url} without CSRF`).toBe(403);
    }
  });

  it('starts on the built-in catalog and makes no request on its own', async () => {
    const { app, s, web } = await start();
    expect(json(await get(app, '/api/catalog', s))).toEqual({ builtIn: BUILT_IN_CATALOG_REF, overlay: null, latest: null, autoCheck: false, updateAvailable: false });
    expect(web.calls).toEqual([]);
  });

  it('asks GitHub for the version number only', async () => {
    const { app, s, web } = await start();
    const v = json(await post(app, '/api/catalog/check', {}, authed(s)));
    expect(v.latest.ref).toBe('v99.1.0');
    expect(v.updateAvailable).toBe(true);
    expect(web.calls).toEqual(['https://api.github.com/repos/gethomepage/homepage/releases/latest']);
  });

  it('reads the docs, shows what is new, and changes nothing until apply', async () => {
    const { app, s, web } = await start({ extra: { ...NEW, ...sonarrMore() } });
    await post(app, '/api/catalog/check', {}, authed(s));
    const out = await fetchDocs(app, s);
    const result = out.at(-1).result;
    expect(out.slice(0, -1).every((l) => typeof l.done === 'number' && l.total === out[0].total)).toBe(true);
    expect(out.at(-2).done).toBe(out[0].total);
    expect(result.ref).toBe('v99.1.0');
    expect(result.changes).toEqual([
      { t: 'brandnew', n: 'Brand New', kind: 'new', keys: ['url', 'key'], fields: ['one', 'two'], values: [] },
      { t: 'sonarr', n: 'Sonarr', kind: 'changed', keys: ['freshOption'], fields: ['freshField'], values: [] },
    ]);
    expect(web.calls.every((u) => u.startsWith('https://gethomepage.dev/') || u.startsWith('https://api.github.com/repos/gethomepage/homepage/'))).toBe(true);
    expect(json(await get(app, '/api/catalog', s)).overlay).toBeNull();

    const v = json(await post(app, '/api/catalog/apply', {}, authed(s)));
    expect(v.overlay.ref).toBe('v99.1.0');
    expect(v.overlay.entries.map((e: any) => e.t)).toEqual(['brandnew', 'sonarr']);
    expect(v.updateAvailable).toBe(false);
    expect((await post(app, '/api/catalog/apply', {}, authed(s))).statusCode).toBe(409); // a preview is used once

    const back = json(await app.inject({ method: 'DELETE', url: '/api/catalog', headers: authed(s) }));
    expect(back.overlay).toBeNull();
    expect(back.updateAvailable).toBe(true);
  });

  it('finds new values of options, also of info widgets', async () => {
    const more = (type: string, option: string, comment: string) => pageOf(type, type, [], null).replace('</code></pre>', `  ${option} # ${comment}\n</code></pre>`);
    const { app, s } = await start({ extra: { calendar: more('calendar', 'view: monthly', `possible values monthly, agenda, yearly, ${'x'.repeat(61)}`) },
      info: { search: more('x', '', '').replace(/widget:[\s\S]*<\/code><\/pre>/, '- search:\n    target: _self # One of _self, _blank, _parent, _top or _new\n</code></pre>') } });
    const { changes } = (await fetchDocs(app, s)).at(-1).result;
    /* the pages of this test name one option only */
    expect(changes[0].gone).toContain('maxEvents');
    expect(changes.map(({ gone: _, ...c }: any) => c)).toEqual([
      { t: 'calendar', n: 'Calendar', kind: 'changed', keys: [], fields: [], values: [['view', ['yearly']]] },
      { t: 'search', n: 'Search', kind: 'changed', keys: [], fields: [], values: [['target', ['_new']]], info: true },
    ]);
    const v = json(await post(app, '/api/catalog/apply', {}, authed(s)));
    expect(v.overlay.entries[0].o.view.v).toEqual(['monthly', 'agenda', 'yearly']);
    expect(v.overlay.info[0].o.target.v).toContain('_new');
  });

  it('takes over the chosen widgets only, keeps what was taken before and undoes one step', async () => {
    const { app, s } = await start({ extra: { ...NEW, ...sonarrMore() } });
    await post(app, '/api/catalog/check', {}, authed(s));
    const types = (v: any) => v.overlay?.changes.map((c: any) => c.t) ?? null;
    const apply = async (body: object) => json(await post(app, '/api/catalog/apply', body, authed(s)));
    await fetchDocs(app, s);
    expect((await post(app, '/api/catalog/apply', { ids: ['sonarr', 'radarr'] }, authed(s))).statusCode).toBe(409); // radarr is not in the preview
    const first = await apply({ ids: ['sonarr'] });
    expect([types(first), first.overlay.ref, first.updateAvailable]).toEqual([['sonarr'], null, true]); // brandnew is still open
    expect((await fetchDocs(app, s)).at(-1).result.taken).toEqual(['sonarr']);
    const second = await apply({ ids: ['brandnew'] });
    expect([types(second), second.overlay.ref, second.updateAvailable]).toEqual([['sonarr', 'brandnew'], 'v99.1.0', false]);
    const undo = (applied: string) => post(app, '/api/catalog/undo', { applied }, authed(s));
    expect((await undo(first.overlay.date)).statusCode).toBe(409); // the button of the first update must not take the second one back
    expect(types(json(await undo(second.overlay.date)))).toEqual(['sonarr']);
    expect((await undo(second.overlay.date)).statusCode).toBe(409);
  });

  it('reads the page of a single widget', async () => {
    const { app, s, web } = await start({ extra: { ...NEW, ...sonarrMore() }, broken: ['radarr'] });
    const one = (body: object) => post(app, '/api/catalog/fetch-one', body, authed(s));
    const r = json(await one({ type: 'sonarr' }));
    expect(web.calls).toEqual(['https://gethomepage.dev/widgets/services/sonarr/']);
    expect([r.changes.length, r.changes[0].keys, r.taken]).toEqual([1, ['freshOption'], []]);
    await fetchDocs(app, s); // reading everything does not replace the preview of the one
    const v = json(await post(app, '/api/catalog/apply', { ids: ['sonarr'], one: true }, authed(s)));
    expect([v.overlay.changes.length, v.overlay.ref]).toEqual([1, null]);
    expect(json(await one({ type: 'sonarr' })).taken).toEqual(['sonarr']);
    expect((await one({ type: 'radarr' })).statusCode).toBe(502);
    expect((await one({ type: '../../evil' })).statusCode).toBe(404);
    expect(json(await get(app, '/api/catalog', s)).overlay.changes).toHaveLength(1);
  });

  it('two widgets can be compared at the same time', async () => {
    const more = sonarrMore();
    const { app, s } = await start({ extra: more });
    const one = (type: string) => post(app, '/api/catalog/fetch-one', { type }, authed(s));
    expect(json(await one('sonarr')).changes).toHaveLength(1);
    expect((await one('radarr')).statusCode).toBe(200);
    expect((await post(app, '/api/catalog/apply', { ids: ['sonarr'], one: true }, authed(s))).statusCode).toBe(200);
  });

  it('says so when the homepage docs have no page for a widget', async () => {
    const { app, s, web } = await start();
    for (const body of [{ type: 'ical' }, { type: 'unifi_console' }, { type: 'weatherapi', info: true }]) {
      const r = await post(app, '/api/catalog/fetch-one', body, authed(s));
      expect([r.statusCode, json(r).error], body.type).toEqual([404, 'catalog-unknown']);
    }
    expect(web.calls).toEqual([]);
  });

  it('drops an overlay from a version that did not know values', async () => {
    const { app, s, cfg } = await start({ extra: NEW });
    await fetchDocs(app, s);
    await post(app, '/api/catalog/apply', {}, authed(s));
    const file = path.join(cfg.dataDir, 'catalog.json');
    const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
    delete stored.overlay.format;
    fs.writeFileSync(file, JSON.stringify(stored));
    expect(json(await get(app, '/api/catalog', s)).overlay).toBeNull();
  });

  it('keeps the catalog when pages do not answer', async () => {
    const a = await start({ extra: NEW, broken: ['sonarr', 'radarr'] });
    const err = (await fetchDocs(a.app, a.s)).at(-1);
    expect(err).toMatchObject({ error: 'catalog-incomplete', failed: 2 });
    expect((await post(a.app, '/api/catalog/apply', {}, authed(a.s))).statusCode).toBe(409);
  });

  it('keeps the catalog when the site looks different', async () => {
    const b = await start({ empty: true });
    expect((await fetchDocs(b.app, b.s)).at(-1).error).toBe('catalog-layout');
    expect(json(await get(b.app, '/api/catalog', b.s)).overlay).toBeNull();
  });

  it('drops text from the docs that does not look like catalog data', async () => {
    const evil = `<html><body><article><h1>${'T'.repeat(300)}</h1><div class="language-yaml highlight"><pre><code>widget:\n  type: evil\n  bad key&lt;script&gt;: x\n  url: ${'v'.repeat(900)}\n</code></pre></div></article></body></html>`;
    const { app, s } = await start({ extra: { evil } });
    const c = (await fetchDocs(app, s)).at(-1).result.changes.find((x: any) => x.t === 'evil');
    expect(c.n).toHaveLength(80);
    expect(c.keys).toEqual(['url']);
    const v = json(await post(app, '/api/catalog/apply', {}, authed(s)));
    expect(v.overlay.entries[0].f[0][1]).toHaveLength(300);
  });

  it('after a failure asks again only after an hour, and changes at the same time keep each other', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { data } = await start();
    let calls = 0, ok = false;
    const c = new CatalogUpdater(data, async () => { calls++; return { ok, status: ok ? 200 : 503, text: async () => '{"tag_name":"v99.1.0"}' }; });
    await c.setAutoCheck(true); await c.view();
    expect(calls).toBe(1);
    vi.setSystemTime(Date.now() + 3600_000); await c.view();
    expect(calls).toBe(2);
    ok = true;
    await Promise.all([c.checkLatest(), c.setAutoCheck(false)]);
    expect(await c.view()).toMatchObject({ autoCheck: false, latest: { ref: 'v99.1.0' } });
  });

  it('looks for a new version by itself only when switched on', async () => {
    const { app, s, web } = await start();
    await app.inject({ method: 'PUT', url: '/api/catalog', payload: { autoCheck: true }, headers: authed(s) });
    expect(json(await get(app, '/api/catalog', s)).latest.ref).toBe('v99.1.0');
    await get(app, '/api/catalog', s);
    expect(web.calls).toHaveLength(1); // checked a moment ago, not again
  });
});

describe('newerThan', () => {
  it('compares version numbers, not text', () => {
    expect(newerThan('v2.10.0', 'v2.6.0')).toBe(true);
    expect(newerThan('v2.6.0', 'v2.10.0')).toBe(false);
    expect(newerThan('v2.6.0', 'v2.6.0')).toBe(false);
    expect(newerThan('v2.6.1', null)).toBe(true);
  });
});
