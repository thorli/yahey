import { describe, expect, it } from 'vitest';
import * as yaml from 'js-yaml';
import { INFO_WIDGETS, WIDGET_CATALOG, applyImportFile, breaksGroup, buildAll, checkConfig, copyPairs, emptyConfig, fileError, homepageProblem, newBookmark, newGroup, newInfoWidget, newService, newWidget } from '../src';
import type { Config, Pair, Service } from '../src';

/* homepage 2.10, src/utils/config/yaml.js: another parser than ours, with dates and merge keys */
const schema = yaml.CORE_SCHEMA.withTags(yaml.timestampTag, yaml.mergeTag, yaml.legacyMapTag);
const homepage = (text: string) => yaml.load(text, { schema }) as any;
const t = (k: string, p?: Record<string, unknown>) => String(p?.reason ?? k);

const NASTY = ['a\u0007b', 'a\u007fb', 'a\u0085b', 'a\u2028b', '\ufeffx', 'tab\there', 'two\nlines', '2024-01-01', '2024-1-1', '2024-01-01 10:00:00', '2024-01-01T10:00:00Z', '<<', '=', '~', 'null', 'yes', 'NO',
  '007', '1e3', '0x1F', '0b101', '1_000', '.inf', '1:30', '${a: b}', '${a #b}', '${X}', '{{HOMEPAGE_VAR_X}}', '[WIP]', '{abc}', '- x', '? x', ': x', 'a: b', 'a #b', '#a', '&a', '*a', '!a', '!!str a', '|', '>', '%a', '@a', '`a',
  "'", '"', 'it\'s "so"', '\\', ' lead', 'trail ', '---', '...', '--- a', '😀 ü', 'constructor', '__proto__', 'x'.repeat(900), '5', '-3', '2.5', 'true'];

const cfgWith = (s: Partial<Service>, name = 'S'): Config => ({ ...emptyConfig(), groups: [{ ...newGroup('G'), items: [{ ...newService(name), href: 'http://a', ...s }] } as Config['groups'][number]] });
const services = (cfg: Config) => buildAll(cfg)['services.yaml'];

describe('homepage reads what the editor writes', () => {
  it.each(NASTY)('text %j arrives as it was typed', (v) => {
    const text = services(cfgWith({ description: v, icon: v }, v));
    const entry = homepage(text)[0].G[0];
    expect(Object.keys(entry)).toEqual([v]);
    expect(String(entry[v].description)).toBe(v);
    expect(entry[v].icon).toBe(v); // always text, homepage calls startsWith()
    const back = applyImportFile(emptyConfig(), 'services.yaml', text, t).cfg.groups[0].items[0];
    expect(back.name).toBe(v);
    if (!v.includes('\n')) expect([back.description, back.icon]).toEqual([v, v]);
  });

  it.each(NASTY)('%j as a group, password and header', (v) => {
    const w = { ...newWidget(), type: 'customapi', fields: [['password', v]] as Pair[], headers: [['X-A', v]] as Pair[] };
    const cfg = cfgWith({ widgets: [w] });
    cfg.groups[0].name = v;
    const group = homepage(services(cfg))[0];
    expect(Object.keys(group)).toEqual([v]);
    expect([group[v][0].S.widget.password, group[v][0].S.widget.headers['X-A']].map(String)).toEqual([v, v]);
    expect(Object.keys(homepage(buildAll(cfg)['settings.yaml']).layout)).toEqual([v]);
  });

  it('every template of a widget and everything that is added new can be loaded', () => {
    for (const c of WIDGET_CATALOG) {
      const text = services(cfgWith({ widgets: [{ ...newWidget(), type: c.t, fields: copyPairs(c.f), block: c.b ?? '' }] }));
      expect(() => homepage(text), c.t).not.toThrow();
      expect(homepageProblem('services.yaml', text), c.t).toBeUndefined();
    }
    for (const w of INFO_WIDGETS) expect(() => homepage(buildAll({ ...emptyConfig(), infoWidgets: [newInfoWidget(w.type)] })['widgets.yaml']), w.type).not.toThrow();
    const built = buildAll({ ...emptyConfig(), groups: [newGroup('A'), newGroup('B', 'bookmark'), { ...newGroup('C'), items: [] } as Config['groups'][number]] });
    for (const n of ['services.yaml', 'bookmarks.yaml', 'settings.yaml'] as const) { homepage(built[n]); expect(homepageProblem(n, built[n])).toBeUndefined(); }
    expect(() => new URL(homepage(built['bookmarks.yaml'])[0].B[0]['Bookmark 1'][0].href)).not.toThrow();
  });

  it('names every object has are ordinary names for options and types', () => {
    const w = { ...newWidget(), type: 'constructor', fields: [['constructor.x', '1'], ['toString.y', '2'], ['__proto__.z', '3']] as Pair[] };
    const cfg = cfgWith({ widgets: [w] });
    expect(services(cfg)).toMatch(/constructor:\n +x: 1\n +toString:\n +y: 2\n +__proto__:\n +z: 3/);
    expect(() => checkConfig(cfg)).not.toThrow();
  });
});

describe('homepageProblem', () => {
  it.each([
    ['- X:', 'group'], ['- X', 'entry'], ['-', 'entry'], ['a: b', 'list'], ['- X:\n    a: b', 'group'],
    ['- X:\n    - ', 'group-entry'], ['- X:\n    - Y:\n        href: !secret x', 'tag'], ['- X:\n    - Y:\n        href: "a\u0007b"', 'control'],
    ['- X:\n    - Y:\n        - Z:', undefined], ['- X: []', undefined], ['', undefined], ['# nothing yet', undefined], ['- X:\n    - Y:', undefined], ['- X:\n    - Y:\n        href: 😀', undefined],
  ] as Array<[string, string | undefined]>)('%j', (text, problem) => {
    expect(homepageProblem('services.yaml', text)?.code).toBe(problem);
  });

  it('a bookmark contains a list, an info widget may be empty', () => {
    expect(homepageProblem('bookmarks.yaml', '- X:\n    - Y:\n        href: a')).toEqual({ code: 'bookmark', params: { name: 'Y' } });
    expect(homepageProblem('bookmarks.yaml', '- X:\n    - Y:\n        - href: a')).toBeUndefined();
    expect(homepageProblem('widgets.yaml', '- logo:')).toBeUndefined();
    expect(homepageProblem('settings.yaml', 'title: a')).toBeUndefined();
  });

  it('fileError says why the editor cannot read a file', () => {
    expect(fileError('services.yaml', '- A:\n    - B:\n        description: foo: bar\n', t)).toMatch(/line 3/);
    expect(fileError('services.yaml', '- A:\n    - B:\n', t)).toBeUndefined();
  });
});

describe('address of a bookmark', () => {
  it('homepage needs a full one if there is no description', () => {
    const b = (href: string, description = '') => breaksGroup({ ...newBookmark('B', href), description });
    expect(['', 'example.com', '/local', 'http:// x'].map((h) => b(h))).toEqual([true, true, true, true]);
    expect([b('https://example.com'), b('{{HOMEPAGE_VAR_X}}'), b('example.com', 'text')]).toEqual([false, false, false]);
  });
});
