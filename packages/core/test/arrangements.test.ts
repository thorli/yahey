import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { ARRANGEMENTS, applyArrangement as arrange, applyImportBatch, applyTemplate, buildAll, childGroups, emptyConfig, fitColumns, groupsSideBySide, newGroup, patchIds, patchYaml } from '../src';
import type { Arrangement, Config, Group } from '../src';
import { t } from './helpers';

const service = (n: string) => `    - ${n}:\n        href: http://x\n`;
const FILES = [
  { name: 'services.yaml', text: `- 🐳 Net:\n${[1, 2, 3, 4, 5].map((i) => service(`N${i}`)).join('')}- Media:\n    - Inner A:\n        - A1:\n            href: http://a\n    - Inner B:\n        - B1:\n            href: http://b\n- Both:\n${service('S1')}` },
  { name: 'bookmarks.yaml', text: '- Links:\n    - L1:\n        - href: http://l\n- Both:\n    - L2:\n        - href: http://m\n' },
  { name: 'settings.yaml', text: 'title: Mine # my title\nunknownKey: 1\nlayout:\n  # the links\n  Links:\n    tab: Old\n    iconsOnly: true\n  🐳 Net:\n    icon: mdi-lan # net\n    header: false\n    tab: Old\n  Media:\n    initiallyCollapsed: true\n  Both:\n    style: row\n    columns: 2\n' },
];
const load = (files = FILES): Config => applyImportBatch(emptyConfig(), files, t).cfg;
const layout = (cfg: Config) => (parse(patchYaml(cfg.raw!['settings.yaml']!, cfg.snap!['settings.yaml']!, buildAll(cfg)['settings.yaml'], patchIds(cfg, 'settings.yaml')).text) as { layout: Record<string, Record<string, unknown>> }).layout;

const applyArrangement = (cfg: Config, id: Arrangement) => arrange(cfg, id, { service: 'Services', bookmark: 'Links!' });

describe('arrangements', () => {
  it('fits the columns to the number of things', () => {
    expect([0, 1, 4, 5, 6, 7, 8, 9, 12].map((n) => fitColumns(n, 4, 6))).toEqual([1, 1, 4, 5, 6, 4, 4, 5, 6]);
    expect([2, 5, 6, 7, 8, 9].map((n) => fitColumns(n, 3, 4))).toEqual([2, 3, 3, 4, 4, 3]);
  });

  it('puts the groups of one kind next to each other and leaves nested and other groups', () => {
    const row = (name: string, kind: 'service' | 'bookmark', parent?: string) => ({ ...newGroup(name, kind), id: name + kind, style: 'row', ...(parent && { parent }) }) as Group;
    const groups = [row('A', 'service'), row('Inner', 'service', 'Aservice'), row('Both', 'service'), row('L', 'bookmark'), row('Both', 'bookmark')];
    const changed = (kind: 'service' | 'bookmark') => groupsSideBySide(groups, kind).filter((g) => g.style === 'columns').map((g) => g.id);
    expect(changed('service')).toEqual(['Aservice', 'Bothservice', 'Bothbookmark']);
    expect(changed('bookmark')).toEqual(['Bothservice', 'Lbookmark', 'Bothbookmark']);
  });

  it.each(ARRANGEMENTS)('%s leaves services, bookmarks and what it does not arrange', (id) => {
    const before = load(), after = applyArrangement(before, id);
    const [a, b] = [buildAll(before), buildAll(after)];
    expect([b['services.yaml'], b['bookmarks.yaml']]).toEqual([a['services.yaml'], a['bookmarks.yaml']]);
    const l = layout(after);
    expect(l['🐳 Net']).toMatchObject({ icon: 'mdi-lan', header: false });
    expect(l.Media.initiallyCollapsed).toBe(true);
    expect(after.groups.filter((g) => g.parent)).toEqual(before.groups.filter((g) => g.parent));
  });

  it.each(ARRANGEMENTS)('%s is the same whichever arrangement was there before', (id) => {
    /* `dense` keeps the order it finds, so only that may differ */
    const written = (cfg: Config) => (id === 'dense' ? parse(buildAll(cfg)['settings.yaml']) : buildAll(cfg)['settings.yaml']);
    for (const before of ARRANGEMENTS) expect(written(applyArrangement(applyArrangement(load(), before), id))).toEqual(written(applyArrangement(load(), id)));
  });

  it('dense: rows with fitting columns, also for a group of groups and for a name both kinds use', () => {
    const l = layout(applyArrangement(load(), 'dense'));
    expect(l['🐳 Net']).toMatchObject({ style: 'row', columns: 5 });
    expect(l.Media).toMatchObject({ style: 'row', columns: 2 });
    expect(l.Both).toMatchObject({ style: 'row', columns: 1 });
    expect(l.Links).not.toHaveProperty('tab');
  });

  it('showcase: the first service group large, the others side by side', () => {
    const l = layout(applyArrangement(load(), 'showcase'));
    expect(l['🐳 Net']).toMatchObject({ style: 'row', columns: 2 });
    expect([l.Media?.style, l.Both?.style, l.Links?.style]).toEqual([undefined, undefined, undefined]);
  });

  it('split: a tab for services and one for bookmarks, small neighbours share a line', () => {
    const l = layout(applyArrangement(load(), 'split'));
    expect(l['🐳 Net']).toMatchObject({ style: 'row', columns: 3, tab: 'Services' });
    expect(l.Media).toEqual({ initiallyCollapsed: true, tab: 'Services' });
    expect(l.Both).toMatchObject({ tab: 'Services' });
    expect(l.Links).toMatchObject({ tab: 'Links!' });
    const alone = applyArrangement(load(FILES.filter((f) => f.name !== 'bookmarks.yaml')), 'split');
    expect(alone.groups.filter((g) => !g.parent && g.kind === 'service').map((g) => g.tab)).toEqual(['', '', '']);
  });

  it('tabs: every service group has its own, bookmarks are on all of them', () => {
    const l = layout(applyArrangement(load(), 'tabs'));
    expect(Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v?.tab]))).toEqual({ '🐳 Net': '🐳 Net', Media: 'Media', Both: 'Both', Links: undefined });
  });

  it('dock: bookmarks on top as icons without a heading, never collapsed, with the comments of the file', () => {
    const before = load();
    const cfg = applyArrangement({ ...before, settings: { ...before.settings, groupsInitiallyCollapsed: true } }, 'dock');
    expect(childGroups(cfg.groups).map((g) => g.name)).toEqual(['Links', 'Both', '🐳 Net', 'Media', 'Both']);
    expect(layout(cfg).Links).toMatchObject({ iconsOnly: true, header: false, initiallyCollapsed: false });
    expect(layout(cfg).Both?.header).toBeUndefined();
    const { text } = patchYaml(cfg.raw!['settings.yaml']!, cfg.snap!['settings.yaml']!, buildAll(cfg)['settings.yaml'], patchIds(cfg, 'settings.yaml'));
    for (const kept of ['# my title', 'unknownKey: 1', '# the links', '# net']) expect(text).toContain(kept);
  });

  it('works without groups, and a design leaves the arrangement', () => {
    for (const id of ARRANGEMENTS) expect(applyArrangement(emptyConfig(), id).groups).toEqual([]);
    const cfg = applyArrangement(load(), 'dock');
    const { groups, settings } = applyTemplate({ ...cfg, settings: { ...cfg.settings, fullWidth: true, maxGroupColumns: 7 } }, 'dracula', false);
    expect(groups).toBe(cfg.groups);
    expect(settings).toMatchObject({ fullWidth: true, maxGroupColumns: 7 });
  });
});
