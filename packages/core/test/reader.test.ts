import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, applyImportFile, buildAll, emptyConfig } from '../src';
import type { Config, ServiceGroup } from '../src';
import { t } from './helpers';

const read = (file: string, text: string, base: Config = emptyConfig()) => applyImportFile(base, file, text, t);
const services = (text: string) => read('services.yaml', text).cfg.groups as ServiceGroup[];

describe('reader: services.yaml', () => {
  it('reads properties after the widget as properties of the entry', () => {
    const [g] = services('- G:\n    - A:\n        widget:\n          type: x\n          url: u\n        description: danach\n');
    expect(g.items[0].description).toBe('danach');
    expect(g.items[0].widgets[0].fields).toEqual([['url', 'u']]);
  });

  it('keeps empty groups', () => {
    const groups = services('- Leer: []\n- G:\n    - A:\n        href: x\n');
    expect(groups.map((g) => [g.name, g.items.length])).toEqual([['Leer', 0], ['G', 1]]);
  });

  it('keeps # and quotes in values', () => {
    const [g] = services('- G:\n    - A:\n        description: "Hallo #1"\n        href: "http://x/#teil"\n');
    expect(g.items[0].description).toBe('Hallo #1');
    expect(g.items[0].href).toBe('http://x/#teil');
  });

  it('reads headers as separate lines and fields again afterwards', () => {
    const [g] = services('- G:\n    - A:\n        widget:\n          type: customapi\n          headers:\n            X-Key: abc\n          url: u\n');
    const w = g.items[0].widgets[0];
    expect(w.headers).toEqual([['X-Key', 'abc']]);
    expect(w.fields).toEqual([['url', 'u']]);
  });

  it('turns a simple fields list back into comma-separated values, in any notation', () => {
    for (const body of ['fields:\n            - wanted\n            - queued\n', 'fields: ["wanted", "queued"]\n', 'fields: "wanted, queued"\n']) {
      const [g] = services(`- G:\n    - A:\n        widget:\n          type: sonarr\n          ${body}`);
      expect(g.items[0].widgets[0].fields).toEqual([['fields', 'wanted, queued']]);
    }
  });

  it('splits mappings and requestBody of customapi', () => {
    const [g] = services('- G:\n    - A:\n        widget:\n          type: customapi\n          url: u\n          requestBody:\n            foo: bar\n          mappings:\n            - field: a.b\n              label: L\n');
    const w = g.items[0].widgets[0];
    expect(w.requestBody).toContain('foo: bar');
    expect(w.mappings.map((m) => [m.field, m.label])).toEqual([['a.b', 'L']]);
  });

  it('reads several widgets of a widgets list', () => {
    const [g] = services('- G:\n    - A:\n        widgets:\n          - type: a\n            url: u\n          - type: b\n');
    expect(g.items[0].widgets.map((w) => w.type)).toEqual(['a', 'b']);
  });

  it('reads names made of numbers and special characters', () => {
    const groups = services('- 2024:\n    - 1:\n        href: x\n- Größe & Co:\n    - Ä:\n        href: y\n');
    expect(groups.map((g) => [g.name, g.items[0].name])).toEqual([['2024', '1'], ['Größe & Co', 'Ä']]);
  });

  it('reads numbers and booleans as text', () => {
    const [g] = services('- G:\n    - A:\n        ping: 123\n        showStats: true\n        widget:\n          type: x\n          interval: 5\n          flag: true\n');
    expect(g.items[0].ping).toBe('123');
    expect(g.items[0].showStats).toBe(true);
    expect(g.items[0].widgets[0].fields).toEqual([['interval', '5'], ['flag', 'true']]);
  });

  it('reports when there are no groups in it', () => {
    const r = read('services.yaml', 'a: 1\n');
    expect(r.msgs.some((m) => m.level === 'err' && m.text.includes('import.noGroups'))).toBe(true);
    expect(r.cfg.groups).toEqual([]);
  });
});

describe('reader: other files', () => {
  it('reads bookmarks.yaml as a list of single values', () => {
    const { cfg } = read('bookmarks.yaml', '- Dev:\n    - GitHub:\n        - abbr: GH\n          href: https://github.com/\n          icon: si-github\n');
    expect(cfg.groups[0].items[0]).toMatchObject({ name: 'GitHub', abbr: 'GH', href: 'https://github.com/', icon: 'si-github' });
  });

  it('reads widgets.yaml with nested options and lists', () => {
    const { cfg } = read('widgets.yaml', '- datetime:\n    format:\n      timeStyle: short\n- glances:\n    metrics:\n      - cpu\n      - mem\n- logo: {}\n');
    expect(cfg.infoWidgets.map((w) => [w.type, w.fields])).toEqual([
      ['datetime', [['format.timeStyle', 'short']]],
      ['glances', [['metrics', '[cpu, mem]']]],
      ['logo', []],
    ]);
  });

  it('reports an empty widgets.yaml', () => {
    const r = read('widgets.yaml', '[]\n');
    expect(r.msgs.map((m) => m.level)).toEqual(['ok', 'warn']);
  });

  it('takes over the layout in file order, also with numbers as names', () => {
    const base = read('services.yaml', '- Media:\n    - A:\n        href: x\n- Infra:\n    - B:\n        href: y\n- 2024:\n    - C:\n        href: z\n').cfg;
    const { cfg } = read('settings.yaml', 'layout:\n  Infra:\n    style: row\n    columns: 4\n  Media:\n    columns: 2\n  2024:\n    iconsOnly: true\n', base);
    expect(cfg.groups.map((g) => g.name)).toEqual(['Infra', 'Media', '2024']);
    expect(cfg.groups[0]).toMatchObject({ style: 'row', columns: 4 });
  });

  it('reads settings.yaml with values, background and quicklaunch', () => {
    const { cfg } = read('settings.yaml', 'title: "Zuhause #1"\ntheme: light\nmaxGroupColumns: 5\nfullWidth: true\nbackground:\n  image: /a.png\n  blur: sm\nquicklaunch:\n  provider: google\n  searchDescriptions: true\n');
    expect(cfg.settings).toMatchObject({ title: 'Zuhause #1', theme: 'light', maxGroupColumns: 5, fullWidth: true });
    expect(cfg.background).toMatchObject({ image: '/a.png', blur: 'sm' });
    expect(cfg.quicklaunch).toMatchObject({ enabled: true, provider: 'google', searchDescriptions: true });
  });

  it('gives bookmarks the columns of the services as homepage does, unless they have their own', () => {
    const columns = (yaml: string) => read('settings.yaml', yaml).cfg.settings.maxBookmarkGroupColumns;
    expect(['maxGroupColumns: 8\n', 'maxGroupColumns: 5\n', 'maxGroupColumns: 8\nmaxBookmarkGroupColumns: 6\n'].map(columns)).toEqual([8, 6, 6]);
    expect(buildAll({ ...DEFAULT_CONFIG, settings: { ...DEFAULT_CONFIG.settings, maxGroupColumns: 8 } })['settings.yaml']).toContain('maxBookmarkGroupColumns: 6');
  });

  it('reads docker.yaml and reports unknown keys', () => {
    const r = read('docker.yaml', 'lokal:\n  socket: /var/run/docker.sock\nfern:\n  host: 192.0.2.2\n  port: 2375\n  swarm: true\n  extra: 1\n');
    expect(r.cfg.dockerServers.map((d) => [d.name, d.mode, d.port, d.swarm])).toEqual([['lokal', 'socket', '', false], ['fern', 'host', '2375', true]]);
    expect(r.msgs.some((m) => m.level === 'warn' && m.text.includes('fern.extra'))).toBe(true);
  });
});

describe('reader and generator', () => {
  it('flow notation and block notation give the same model', () => {
    const block = '- G:\n    - A:\n        href: http://a\n        widget:\n          type: sonarr\n          url: u\n';
    const flow = '[{G: [{A: {href: "http://a", widget: {type: sonarr, url: u}}}]}]\n';
    const strip = (text: string) => JSON.parse(JSON.stringify(read('services.yaml', text).cfg.groups, (k, v) => (k === 'id' ? undefined : v)));
    expect(strip(flow)).toEqual(strip(block));
  });

  it('the generated text is read the same again', () => {
    const text = '- G:\n    - A:\n        href: http://a\n        widget:\n          type: customapi\n          url: u\n          headers:\n            X: y\n          mappings:\n            - field: a\n              label: L\n';
    const first = read('services.yaml', text).cfg;
    const out = (buildAll(first) as Record<string, string>)['services.yaml'];
    const second = read('services.yaml', out).cfg;
    const strip = (c: Config) => JSON.parse(JSON.stringify(c.groups, (k, v) => (k === 'id' ? undefined : v)));
    expect(strip(second)).toEqual(strip(first));
  });
});
