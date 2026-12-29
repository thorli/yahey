import { load as yaml } from 'js-yaml';
import { describe, expect, it } from 'vitest';
import { applyImportBatch, applyImportFile, buildAll, emptyConfig, keepLayout, patchIds, patchYaml } from '../src';
import type { Bookmark, Config, Service } from '../src';
import { t } from './helpers';

const load = (files: Record<string, string>) => applyImportBatch(emptyConfig(), Object.entries(files).map(([name, text]) => ({ name, text })), t).cfg;
/** The file after publishing the change */
const publish = (name: string, text: string, change: (c: Config) => void) => {
  const c = load({ [name]: text });
  const next = structuredClone(c);
  change(next);
  return patchYaml(text, c.snap![name], (buildAll(next) as Record<string, string>)[name], patchIds(next, name));
};

describe('importing groups without a settings.yaml', () => {
  const files = { 'services.yaml': '- G:\n    - a:\n        href: http://a\n', 'settings.yaml': 'layout:\n  G:\n    style: row\n    columns: 4\n    tab: Main\n    icon: mdi-a\n' };
  const incoming = '- G:\n    - b:\n        href: http://b\n- New:\n    - c:\n        href: http://c\n';
  const layout = (c: Config) => (yaml((buildAll(c) as Record<string, string>)['settings.yaml']) as any).layout;

  it('keeps the layout of the groups that are still there', () => {
    const c = load(files);
    const batch = applyImportBatch(c, [{ name: 'services.yaml', text: incoming }], t).cfg;
    const paste = keepLayout(c, applyImportFile(c, 'x', incoming, t, 'services.yaml').cfg);
    for (const next of [batch, paste]) {
      expect(layout(next).G).toEqual({ style: 'row', columns: 4, tab: 'Main', icon: 'mdi-a' });
      expect(next.groups.map((g) => [g.name, g.items.map((x: any) => x.name)])).toEqual([['G', ['b']], ['New', ['c']]]);
    }
  });

  it('an imported settings.yaml decides alone', () => {
    const next = applyImportBatch(load(files), [{ name: 'services.yaml', text: incoming }, { name: 'settings.yaml', text: 'layout:\n  G:\n    columns: 2\n' }], t).cfg;
    expect(layout(next).G).toEqual({ columns: 2 });
  });

  it('keeps the layout too if the settings.yaml in the import cannot be read', () => {
    const next = applyImportBatch(load(files), [{ name: 'services.yaml', text: incoming }, { name: 'settings.yaml', text: 'layout: [' }], t).cfg;
    expect(layout(next).G.columns).toBe(4);
  });

  it('takes the file with the exact name, not an old copy next to it', () => {
    const r = applyImportBatch(emptyConfig(), [{ name: 'c/services.yaml', text: '- Good: []\n' }, { name: 'c/services_old.yaml', text: '- Old: []\n' }], t);
    expect(r.cfg.groups.map((g) => g.name)).toEqual(['Good']);
    expect(r.msgs.filter((m) => m.level === 'skip').map((m) => m.text).join()).toContain('services_old.yaml');
    expect(applyImportBatch(emptyConfig(), [{ name: 'services_old.yaml', text: '- Old: []\n' }], t).cfg.groups.map((g) => g.name)).toEqual(['Old']);
  });
});

describe('unusual spellings are changed, not doubled', () => {
  it('a bookmark that only has an address and an unknown key', () => {
    const r = publish('bookmarks.yaml', '- G:\n    - A:\n        - href: http://a # hi\n          zone: z\n', (c) => { (c.groups[0].items[0] as Bookmark).href = 'http://new'; });
    expect(yaml(r.text)).toEqual([{ G: [{ A: [{ href: 'http://new', zone: 'z' }] }] }]);
    expect(r.text).toContain('# hi');
  });

  it('two names under one dash', () => {
    const text = '- G:\n    - A:\n        href: http://a\n      B:\n        href: http://b\n- H:\n    - C:\n        href: http://c\n';
    const names = (s: string) => (yaml(s) as any[]).map((g) => Object.values(g)[0] as any[]).map((l) => l.flatMap((x) => Object.keys(x)));
    const item = (c: Config, i: number) => c.groups[0].items[i] as Service;
    const edited = publish('services.yaml', text, (c) => { item(c, 1).href = 'http://new'; });
    expect(names(edited.text)).toEqual([['A', 'B'], ['C']]);
    expect(edited.text).toContain('http://new'); expect(edited.text).not.toContain('http://b');
    expect(edited.preserved).toBe(false);
    expect(names(publish('services.yaml', text, (c) => { item(c, 0).href = 'http://new'; }).text)).toEqual([['A', 'B'], ['C']]);
    expect(names(publish('services.yaml', text, (c) => { c.groups[0].items.splice(1, 1); }).text)).toEqual([['A'], ['C']]);
    expect(names(publish('services.yaml', text, (c) => { (c.groups[1].items as Service[]).push(...(c.groups[0].items as Service[]).splice(1, 1)); }).text)).toEqual([['A'], ['C', 'B']]);
  });

  it('a service with widget and widgets', () => {
    const text = '- G:\n    - A:\n        widget:\n          type: sonarr\n          url: http://x\n        widgets:\n          - type: radarr\n            url: http://y\n';
    const types = (s: string) => { const a = (yaml(s) as any)[0].G[0].A; return [a.widget, ...(a.widgets ?? [])].filter(Boolean).map((w: any) => `${w.type} ${w.url}`); };
    const w = (c: Config) => (c.groups[0].items[0] as Service).widgets;
    expect(types(publish('services.yaml', text, (c) => { w(c).splice(0, 1); }).text)).toEqual(['radarr http://y']);
    expect(types(publish('services.yaml', text, (c) => { w(c)[0].fields = w(c)[0].fields.map(([k, v]) => [k, k === 'url' ? 'http://new' : v]); }).text)).toEqual(['sonarr http://new', 'radarr http://y']);
  });

  it('an odd entry stays as it is while something else changes', () => {
    const odd = '- G1:\n    - A:\n        href: http://a # a\n        future: 1\n  G2:\n    - B:\n        href: http://b\n- G3: # three\n    - C:\n        href: http://c\n';
    const r = publish('services.yaml', odd, (c) => { (c.groups[2].items[0] as Service).href = 'http://new'; });
    expect([r.text, r.preserved]).toEqual([odd.replace('http://c', 'http://new'), true]);
    const both = '- G:\n    - A:\n        href: http://a # a\n        widget:\n          type: x # w\n        widgets:\n          - type: y\n            future: 1\n';
    const s = publish('services.yaml', both, (c) => { (c.groups[0].items[0] as Service).href = 'http://new'; });
    expect([s.text, s.preserved]).toEqual([both.replace('http://a', 'http://new'), true]);
  });

  it('a file changed outside: the only widget there is not taken for ours', () => {
    const mine = (type: string, url: string, more = '') => `- G:\n    - A:\n        widgets:\n          - type: ${type}\n            url: ${url}\n${more}`;
    const c = load({ 'services.yaml': mine('sonarr', 'http://s') });
    const next = structuredClone(c);
    (next.groups[0].items[0] as Service).widgets[0].fields = [['url', 'http://new']];
    const r = patchYaml(mine('radarr', 'http://r', '            key: abc\n'), c.snap!['services.yaml'], (buildAll(next) as Record<string, string>)['services.yaml'], patchIds(next, 'services.yaml'));
    expect(r.text).toContain('type: sonarr'); expect(r.text).toMatch(/type: radarr\n\s+url: http:\/\/r\n/);
  });

  it('an empty list of mappings', () => {
    const r = publish('services.yaml', '- G:\n    - A:\n        widget:\n          type: customapi\n          url: http://x # u\n          mappings: []\n', (c) => {
      const w = (c.groups[0].items[0] as Service).widgets[0];
      w.mappings = [{ ...w.mappings[0], field: 'a', label: 'b' }];
    });
    expect((yaml(r.text) as any)[0].G[0].A.widget.mappings).toEqual([{ field: 'a', label: 'b' }]);
  });
});
