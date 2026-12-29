import { afterEach, describe, expect, it } from 'vitest';
import { CATALOG_BY_TYPE, CATALOG_META, WIDGET_CATALOG, WIDGET_TYPES, DOC_SLUG_BY_TYPE, BUILT_IN_CATALOG_REF, applyCatalogOverlay, builtInCatalog, builtInInfoWidgets, infoOptions, optionInfo } from '../src/catalog';
import type { CatalogEntry } from '../src/catalog';
import { catalogOptions, docHtmlToMarkdown, mergeDocs, parseInfoDoc, parseServiceDoc, readComment } from '../src/catalog-docs';
import { DOCS_BASE, DOCS_BASE_INFO } from '../src/catalog-docs-base';

/* Shape of a page on gethomepage.dev (MkDocs Material), shortened */
const line = (n: number, html: string) => `<span id="__span-0-${n}"><a id="__codelineno-0-${n}" name="__codelineno-0-${n}" href="#__codelineno-0-${n}"></a>${html}\n</span>`;
const page = (title: string, allowed: string | null, rows: string[]) => `<html><head><title>${title} - Homepage</title></head><body>
<article class="md-content__inner md-typeset">
  <a href="https://github.com/x" class="md-content__button md-icon"><svg viewBox="0 0 24 24"><path d="M1 1"/></svg></a>
  <h1 id="__skip">${title}<a class="headerlink" href="#x">&para;</a></h1>
<p>Find your API key under <code>Settings &gt; General</code>.</p>
${allowed ? `<p>Allowed fields: <code>${allowed}</code>.</p>` : ''}
<div class="language-yaml highlight"><pre><span></span><code>${rows.map((r, i) => line(i + 1, r)).join('')}</code></pre></div>
</article></body></html>`;
const kv = (k: string, v: string, comment = '') => `<span class="w">  </span><span class="nt">${k}</span><span class="p">:</span><span class="w"> </span><span class="l l-Scalar l-Scalar-Plain">${v}</span>${comment && `<span class="w"> </span><span class="c1"># ${comment}</span>`}`;
const sonarr = page('Sonarr', '[&quot;wanted&quot;, &quot;queued&quot;, &quot;series&quot;, &quot;missing&quot;]', [
  '<span class="nt">widget</span><span class="p">:</span>', kv('type', 'sonarr'), kv('url', 'http://sonarr.host.or.ip'), kv('key', 'apikey'), kv('enableQueue', 'true', 'optional, defaults to false'), kv('newOption', 'a &amp; b'),
]);
const docOf = (slug: string, html: string) => parseServiceDoc(slug, docHtmlToMarkdown(html)!);

describe('docs page from gethomepage.dev', () => {
  it('reads title, type, keys with example values and the allowed fields', () => {
    const d = docOf('sonarr', sonarr);
    expect(d).toMatchObject({ slug: 'sonarr', title: 'Sonarr', type: 'sonarr', allowed: ['wanted', 'queued', 'series', 'missing'] });
    expect(d.f).toEqual([['url', 'http://sonarr.host.or.ip'], ['key', 'apikey'], ['enableQueue', 'true'], ['newOption', 'a & b']]);
  });
  it('gives null for a page without an article, and no type for a page without a widget example', () => {
    expect(docHtmlToMarkdown('<html><body>Not found</body></html>')).toBeNull();
    expect(docOf('index', page('Services', null, ['<span class="nt">other</span><span class="p">:</span>'])).type).toBeNull();
  });
});

describe('mergeDocs', () => {
  const base = builtInCatalog();
  it('adds only what is new in the docs since the catalog was built', () => {
    const d = mergeDocs(base, [docOf('sonarr', sonarr)], DOCS_BASE);
    expect(d.changes).toEqual([{ t: 'sonarr', n: CATALOG_BY_TYPE.sonarr.n, kind: 'changed', keys: ['newOption'], fields: ['missing'], values: [] }]);
    const e = d.entries[0];
    expect(e.f.slice(0, CATALOG_BY_TYPE.sonarr.f.length)).toEqual(CATALOG_BY_TYPE.sonarr.f); // existing keys and values stay
    expect(e.f.at(-1)).toEqual(['newOption', 'a & b']);
    expect(e.a).toEqual([...CATALOG_BY_TYPE.sonarr.a!, 'missing']);
  });
  it('reports nothing when the docs say what they said back then', () => {
    const same = base.filter((w) => DOCS_BASE[w.t]).map((w) => ({ slug: w.s, title: w.n, type: w.t, allowed: DOCS_BASE[w.t][1], f: DOCS_BASE[w.t][0].map((k) => [k, 'x'] as [string, string]), b: '', raw: '', opts: Object.fromEntries(Object.entries(DOCS_BASE[w.t][2]).map(([k, v]) => [k, { k: 'list' as const, v }])) }));
    const d = mergeDocs(base, same, DOCS_BASE);
    expect(d.changes).toEqual([]);
    expect(d.pages).toBe(same.length);
  });
  it('adds an unknown widget as new and counts pages without a field list', () => {
    const fresh = docOf('brandnew', page('Brand New', null, ['<span class="nt">widget</span><span class="p">:</span>', kv('type', 'brandnew'), kv('url', 'http://x')]));
    const d = mergeDocs(base, [fresh, { ...docOf('sonarr', sonarr), allowed: null }], DOCS_BASE);
    expect(d.entries.find((e) => e.t === 'brandnew')).toEqual({ s: 'brandnew', t: 'brandnew', n: 'Brand New', f: [['url', 'http://x']] });
    expect(d.changes.find((c) => c.t === 'brandnew')?.kind).toBe('new');
    expect(d.noFields).toBe(1);
  });
});

describe('values of options', () => {
  it('reads values and default from the wording the docs use, and nothing from other sentences', () => {
    const read = (comment: string, example = 'x') => { const { v, d } = readComment(comment, example); return [v.join('|'), d ?? null]; };
    expect(read('possible values monthly, agenda - defaults to monthly')).toEqual(['monthly|agenda', 'monthly']);
    expect(read('optional, "summary", "details", or "both", defaults to "details"')).toEqual(['summary|details|both', 'details']);
    expect(read("options: 'imperial' or 'metric'")).toEqual(['imperial|metric', null]);
    expect(read('One of _self, _blank, _parent or _top')).toEqual(['_self|_blank|_parent|_top', null]);
    expect(read('google, duckduckgo, bing, baidu, brave or custom')).toEqual(['google|duckduckgo|bing|baidu|brave|custom', null]);
    expect(read('bytes (default) or bbytes')).toEqual(['bytes|bbytes', 'bytes']);
    expect(read('or imperial', 'metric')).toEqual(['metric|imperial', null]);
    expect(read('optional, defaults to 1', '2')).toEqual(['', '1']);
    for (const c of ['optional, default is no limit', 'required for v2 or later', 'see the docs, or leave it out', 'username or token']) expect(read(c)[0]).toBe('');
  });

  const md = ['---', 'title: X', '---', 'Allowed values for `span`: `day`, `week`.', '', 'The `metric` field takes the supported metrics:', '', '`cpu`: load', '`disk:<name>`: a disk', '',
    '```yaml', 'widget:', '  type: x', '  url: http://x', '  span: day # default: week', '  metric: cpu', '  on: true', '  key: a, b or c', '  ids: [1, 2] # optional', '```',
    '```yaml', 'widget:', '  type: x', '  late: 3', '  names:', '    - one', '    - two', '  rows:', '    - a: 1', '```'].join('\n');
  it('finds options in every example, with kind, values and example', () => {
    const d = parseServiceDoc('x', md);
    expect(catalogOptions(d.f, d.opts)).toEqual({
      span: { k: 'list', v: ['day', 'week'], d: 'week' }, metric: { k: 'free', v: ['cpu', 'disk:'] }, ids: { k: 'multi' },
      late: { k: 'text', e: '3' }, names: { k: 'multi', e: '[one, two]' },
    });
  });

  it('reads the same from the page on the web as from its source', () => {
    const html = page('X', null, ['<span class="nt">widget</span><span class="p">:</span>', kv('type', 'x'), kv('view', 'a1', 'possible values a1, b1 - defaults to a1')]).replace('<div class="lang', '<p>Allowed values for <code>span</code>: <code>day</code>, <code>week</code>.</p><div class="lang');
    expect(parseServiceDoc('x', docHtmlToMarkdown(html)!).opts).toEqual({ view: { k: 'list', v: ['a1', 'b1'], d: 'a1', e: 'a1' } });
  });

  it('gives nested options of an info widget dotted names', () => {
    const d = parseInfoDoc('datetime.md', '```yaml\n- datetime:\n    text_size: xl\n    format:\n      hour12: true\n```')!;
    expect([d.fields, d.opts['format.hour12']]).toEqual([[['text_size', 'xl'], ['format.hour12', 'true']], { k: 'switch', e: 'true' }]);
  });

  it('adds only values that are new in the docs, and keeps what was corrected in the catalog', () => {
    const cal = CATALOG_BY_TYPE.calendar;
    const doc = (v: string[]) => ({ slug: 'calendar', title: 'Calendar', type: 'calendar', allowed: null, f: cal.f, b: '', raw: '', opts: { view: { k: 'list' as const, v } } });
    expect(mergeDocs(builtInCatalog(), [doc(['monthly', 'agenda'])], DOCS_BASE).changes).toEqual([]);
    const d = mergeDocs(builtInCatalog(), [doc(['monthly', 'agenda', 'yearly'])], DOCS_BASE);
    expect(d.changes[0]).toMatchObject({ t: 'calendar', keys: [], values: [['view', ['yearly']]] });
    expect(d.entries[0].o!.view.v).toEqual(['monthly', 'agenda', 'yearly']);
    expect(d.entries[0].o!.firstDayInWeek).toEqual(cal.o!.firstDayInWeek);
    /* left out of the catalog on purpose: the docs still name it, that is not new */
    const without = builtInCatalog().map((w) => (w.t === 'iframe' ? { ...w, o: undefined } : w));
    const iframe = { ...doc([]), slug: 'iframe', type: 'iframe', f: CATALOG_BY_TYPE.iframe.f, opts: { allowFullscreen: { k: 'switch' as const, e: 'false' } } };
    expect(mergeDocs(without, [iframe], DOCS_BASE).changes).toEqual([]);
  });

  it('reads info widgets too', () => {
    const search = parseInfoDoc('search.md', '```yaml\n- search:\n    provider: google\n    target: _self # One of _self, _blank, _top or _new\n```')!;
    const d = mergeDocs([], [], {}, builtInInfoWidgets(), [search], DOCS_BASE_INFO);
    const { gone, ...change } = d.changes[0];
    expect(d.changes).toHaveLength(1);
    expect(change).toEqual({ t: 'search', n: 'Search', kind: 'changed', keys: [], fields: [], values: [['target', ['_new']]], info: true });
    expect(gone).toContain('focus'); // this page does not name it, the catalog keeps it
    expect(infoOptions(d.info[0])).toContain('focus');
    applyCatalogOverlay([], null, d.info);
    expect(optionInfo('search', 'target', true)?.v).toContain('_new');
    applyCatalogOverlay();
    expect(optionInfo('search', 'target', true)?.v).not.toContain('_new');
  });
});

describe('applyCatalogOverlay', () => {
  afterEach(() => applyCatalogOverlay());
  it('lays entries over the built-in catalog and takes them back', () => {
    const n = WIDGET_CATALOG.length;
    const added: CatalogEntry = { s: 'brandnew', t: 'brandnew', n: 'Brand New', f: [['url', 'http://x']] };
    const changed: CatalogEntry = { ...CATALOG_BY_TYPE.sonarr, a: [...CATALOG_BY_TYPE.sonarr.a!, 'missing'] };
    applyCatalogOverlay([added, changed], 'v9.9.9');
    expect(WIDGET_CATALOG).toHaveLength(n + 1);
    expect(CATALOG_BY_TYPE.brandnew).toEqual(added);
    expect(CATALOG_BY_TYPE.sonarr.a).toContain('missing');
    expect(WIDGET_TYPES).toContain('brandnew');
    expect(DOC_SLUG_BY_TYPE.brandnew).toBe('brandnew');
    expect(CATALOG_META.ref).toBe('v9.9.9');
    applyCatalogOverlay();
    expect(WIDGET_CATALOG).toHaveLength(n);
    expect(CATALOG_BY_TYPE.brandnew).toBeUndefined();
    expect(CATALOG_BY_TYPE.sonarr.a).not.toContain('missing');
    expect(CATALOG_META.ref).toBe(BUILT_IN_CATALOG_REF);
  });
});
