import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { applyImportBatch, buildAll, childGroups, cloneGroup, emptyConfig, entryIds, groupTree, hiddenGroups, moveGroup, nestGroup, newGroup, newService, patchYaml } from '../src';
import { t } from './helpers';

const SERVICES = `# mine
- Media:
    - Plex:
        href: http://plex
        app: plex
    # the arrs
    - Arr:   # nested
        - Sonarr:
            href: http://sonarr
            app: sonarr
        # deeper
        - Deep:
            - Bazarr:
                href: http://bazarr
                app: bazarr
    - Jellyfin:
        href: http://jelly
- Infra:
    - Pi:
        href: http://pi
        app: pi
`;
const SETTINGS = `layout:
  Media:
    style: row
    columns: 4
    Arr:   # nested
      columns: 2
      icon: mdi-tv
      custom: 1
      Deep:
        header: false
  Infra:
    tab: Ops
`;
const load = (services = SERVICES, settings = SETTINGS): any =>
  applyImportBatch(emptyConfig(), [{ name: 'services.yaml', text: services }, { name: 'settings.yaml', text: settings }], t as never).cfg;
const publish = (cfg: any, next: any, file = 'services.yaml') => {
  const ids = entryIds(next)[file] && { base: cfg.snapIds[file], gen: entryIds(next)[file] };
  const r = patchYaml(cfg.raw[file], cfg.snap[file], (buildAll(next) as Record<string, string>)[file], ids);
  expect(r.preserved).toBe(true);
  return r.text;
};
const change = (mutate: (c: any, by: (n: string) => any) => void, file?: string) => {
  const cfg = load(); const next = structuredClone(cfg);
  mutate(next, (n) => next.groups.find((g: any) => g.name === n));
  return publish(cfg, next, file);
};
const tree = (groups: any[], parent?: string): any[] => childGroups(groups, parent).map((g) => [g.name, g.items.map((i: any) => i.name), tree(groups, g.id)]);

describe('reading and writing nested groups', () => {
  it('reads groups at any depth', () => {
    expect(tree(load().groups)).toEqual([['Media', ['Plex', 'Jellyfin'], [['Arr', ['Sonarr'], [['Deep', ['Bazarr'], []]]]]], ['Infra', ['Pi'], []]]);
  });

  it('reads the nested layout options, a tab only at the top level', () => {
    const by = Object.fromEntries(load().groups.map((g: any) => [g.name, g]));
    expect(by.Media).toMatchObject({ style: 'row', columns: 4 });
    expect(by.Arr).toMatchObject({ columns: 2, icon: 'mdi-tv', tab: '' });
    expect(by.Deep.header).toBe(false);
    expect(by.Infra.tab).toBe('Ops');
  });

  it('what is written reads back the same', () => {
    const cfg = load(); const out = buildAll(cfg);
    const again = load(out['services.yaml'], out['settings.yaml']);
    expect(tree(again.groups)).toEqual(tree(cfg.groups));
    const bare = (c: any) => c.groups.map(({ id: _i, parent: _p, items: _t, ...g }: any) => g).sort((a: any, b: any) => a.name.localeCompare(b.name));
    expect(bare(again)).toEqual(bare(cfg));
  });

  it('an emptied nested group stays a group', () => {
    const text = change((c, by) => { by('Deep').items = []; });
    expect(parse(text)[0].Media[1].Arr[1]).toEqual({ Deep: [] });
    expect(tree(load(text).groups)[0][2][0][2]).toEqual([['Deep', [], []]]);
  });

  it('nested groups are listed in the layout like the others, also without options', () => {
    expect(buildAll(load(SERVICES, 'title: x\n'))['settings.yaml']).toMatch(/layout:\n {2}Media:\n {4}Arr:\n {6}Deep:\n {2}Infra:$/);
  });

  it('a nested layout entry without a group is reported', () => {
    const { msgs } = applyImportBatch(emptyConfig(), [{ name: 'services.yaml', text: SERVICES }, { name: 'settings.yaml', text: 'layout:\n  Media:\n    Nope:\n      columns: 2\n' }], ((k: string, v: any) => k + JSON.stringify(v ?? '')) as never);
    expect(msgs.map((m) => m.text).join()).toContain('Nope');
  });
});

describe('publishing nested groups', () => {
  it('without a change the files stay byte for byte', () => {
    expect(change(() => {})).toBe(SERVICES);
    expect(change(() => {}, 'settings.yaml')).toBe(SETTINGS);
  });

  it('a change inside a nested group touches one line', () => {
    expect(change((c, by) => { by('Deep').items[0].href = 'http://NEW'; })).toBe(SERVICES.replace('http://bazarr', 'http://NEW'));
    expect(change((c, by) => { by('Arr').columns = 5; }, 'settings.yaml')).toBe(SETTINGS.replace('columns: 2', 'columns: 5'));
  });

  it('a renamed nested group keeps its comments and its unknown layout keys', () => {
    expect(change((c, by) => { by('Arr').name = 'Servarr'; })).toBe(SERVICES.replace('- Arr:', '- Servarr:'));
    expect(change((c, by) => { by('Arr').name = 'Servarr'; }, 'settings.yaml')).toBe(SETTINGS.replace('Arr:', 'Servarr:'));
  });

  it('a nested group moved to the top level takes everything along', () => {
    const text = change((c, by) => { c.groups = nestGroup(c.groups, by('Arr').id); });
    expect(text).toBe(`# mine
- Media:
    - Plex:
        href: http://plex
        app: plex
    - Jellyfin:
        href: http://jelly
- Infra:
    - Pi:
        href: http://pi
        app: pi
# the arrs
- Arr:   # nested
    - Sonarr:
        href: http://sonarr
        app: sonarr
    # deeper
    - Deep:
        - Bazarr:
            href: http://bazarr
            app: bazarr
`);
  });

  it('a top-level group moved into a nested one, with a service moved out of it', () => {
    const data = parse(change((c, by) => { by('Infra').parent = by('Deep').id; by('Infra').items.push(by('Arr').items.pop()); by('Media').items.push(by('Infra').items.shift()); }));
    expect(data).toEqual([{ Media: [{ Plex: { href: 'http://plex', app: 'plex' } }, expect.anything(), expect.anything(), expect.anything()] }]);
    expect(data[0].Media).toContainEqual({ Pi: { href: 'http://pi', app: 'pi' } });
    expect(data[0].Media).toContainEqual({ Arr: [{ Deep: [{ Bazarr: { href: 'http://bazarr', app: 'bazarr' } }, { Infra: [{ Sonarr: { href: 'http://sonarr', app: 'sonarr' } }] }] }] });
  });

  it('parent and child swap places', () => {
    const data = parse(change((c, by) => { by('Arr').parent = undefined; by('Media').parent = by('Arr').id; }));
    expect(tree(load(JSON.stringify(data)).groups)[1]).toEqual(['Arr', ['Sonarr'], [['Media', ['Plex', 'Jellyfin'], []], ['Deep', ['Bazarr'], []]]]);
    expect(JSON.stringify(data).match(/"app"/g)).toHaveLength(4);
  });

  it('a nested group named like a layout option gets no entry, the key is taken', () => {
    const services = SERVICES.replace('- Arr:', '- style:');
    const cfg = load(services, 'layout:\n  Media:\n    style: row\n    columns: 4\n  Infra:\n'); const next = structuredClone(cfg);
    next.groups.find((g: any) => g.name === 'style').columns = 2;
    next.groups.find((g: any) => g.name === 'Media').columns = 5;
    expect(parse(publish(cfg, next, 'settings.yaml')).layout).toEqual({ Media: { style: 'row', columns: 5 }, Infra: null });
  });

  it('a bookmarks group of the same name does not hide the options of the nested groups', () => {
    const cfg = load(); cfg.groups.unshift({ ...newGroup('Media', 'bookmark'), items: [] });
    const out = buildAll(cfg);
    expect(parse(out['settings.yaml']).layout.Media.Arr).toMatchObject({ columns: 2, icon: 'mdi-tv', Deep: { header: false } });
    expect(entryIds(cfg)['settings.yaml'][0]).toHaveLength(3);
    const again = applyImportBatch(cfg, [{ name: 'settings.yaml', text: out['settings.yaml'].replace('columns: 2', 'columns: 6') }], t as never).cfg;
    expect(again.groups.find((g) => g.name === 'Arr')!.columns).toBe(6);
  });

  describe('settings.yaml keeps what the editor does not know', () => {
    const LAYOUT = (arr: string) => `layout:\n  Media:\n    columns: 4\n    # tv\n    Arr:   # nested\n${arr}      custom: 1\n  Infra:\n    foo: 7\n`;
    const edit = (arr: string, f: (c: any, by: (n: string) => any) => void) => {
      const cfg = load(SERVICES, LAYOUT(arr)); const next = structuredClone(cfg);
      f(next, (n) => next.groups.find((g: any) => g.name === n));
      return publish(cfg, next, 'settings.yaml');
    };
    const ICON = '      icon: x\n';

    it('when the last known option goes, or the first one comes', () => {
      expect(edit(ICON, (_c, by) => { by('Arr').icon = ''; })).toContain('Arr:   # nested\n      custom: 1\n');
      for (const before of ['', '      columns: 3\n']) {
        const text = edit(before, (_c, by) => { by('Arr').icon = 'new'; });
        expect(parse(text).layout.Media.Arr).toMatchObject({ icon: 'new', custom: 1 });
        expect(text).toContain('# nested');
      }
    });

    it('when a group without options is renamed', () => {
      expect(edit('', (_c, by) => { by('Arr').name = 'New'; })).toBe(LAYOUT('').replace('Arr:', 'New:'));
    });

    it('when a group is nested somewhere else, renamed and changed', () => {
      const top = edit(ICON, (c, by) => { c.groups = nestGroup(c.groups, by('Arr').id); Object.assign(by('Arr'), { name: 'New', columns: 5 }); });
      expect(parse(top).layout).toMatchObject({ Media: { columns: 4 }, Infra: { foo: 7 }, New: { icon: 'x', columns: 5, custom: 1 } });
      expect(parse(top).layout.Media.Arr).toBeUndefined();
      expect(top).toContain('  # tv\n  New:   # nested\n');
      const inside = edit(ICON, (c, by) => { c.groups = nestGroup(c.groups, by('Infra').id, by('Arr').id); });
      expect(parse(inside).layout).toMatchObject({ Media: { Arr: { custom: 1, Infra: { foo: 7 } } } });
      expect(parse(inside).layout.Infra).toBeUndefined();
      const swap = edit(ICON, (c, by) => { c.groups = nestGroup(c.groups, by('Arr').id); c.groups = nestGroup(c.groups, by('Media').id, by('Arr').id); });
      expect(parse(swap).layout.Arr).toMatchObject({ custom: 1, icon: 'x', Media: { columns: 4 } });
      expect(parse(swap).layout.Media).toBeUndefined();
    });
  });

  it('emptying a group keeps the comment behind its name', () => {
    expect(change((c, by) => { by('Deep').parent = undefined; by('Arr').items = []; })).toContain('    - Arr:   # nested\n        []\n');
  });

  it('a draft from before nested groups were known leaves them in the file', () => {
    const cfg = load();
    expect(hiddenGroups(cfg, cfg.groups[0])).toEqual([]);
    cfg.groups = childGroups(cfg.groups); delete cfg.snapIds;
    cfg.snap = buildAll(cfg);
    expect(hiddenGroups(cfg, cfg.groups[0])).toEqual(['Arr']); // named in the delete dialog
    const next = structuredClone(cfg); next.groups[0].items = [];
    expect(patchYaml(SERVICES, cfg.snap['services.yaml'], buildAll(next)['services.yaml']).text).toContain('- Bazarr:');
  });

  it('random changes to whole trees: structure as in the editor, every service keeps its unknown key and comment', () => {
    let seed = 11; // fixed, so that a failure stays reproducible
    const pick = (n: number) => { seed = (seed * 1664525 + 1013904223) % 4294967296; return Math.floor((seed / 4294967296) * n); };
    let n = 0;
    const make = (depth: number, pad: string): string => [0, 1].map(() => {
      const k = n++;
      return `${pad}# g${k}.\n${pad}- G${k}:\n` + [0, 1].map((i) => `${pad}    # c${k}x${i}.\n${pad}    - S${k}x${i}:\n${pad}        href: h${k}x${i}\n${pad}        app: a${k}x${i}\n`).join('') + (depth ? make(depth - 1, pad + '    ') : '');
    }).join('');
    const services = make(2, '');
    const plain = load(services, 'title: x\n');
    const layout = (parent?: string, pad = '  '): string => childGroups(plain.groups, parent).map((g) => `${pad}${g.name}: # l${g.name}.\n${pad}  own: o${g.name}\n${layout(g.id, pad + '  ')}`).join('');
    const cfg = load(services, 'layout:\n' + layout());
    const own = new Map(cfg.groups.map((g: any) => [g.id, 'o' + g.name]));
    for (let round = 0; round < 250; round++) {
      const next = structuredClone(cfg);
      for (let k = 0; k < 1 + pick(8); k++) {
        const g = next.groups[pick(next.groups.length)]; const to = next.groups[pick(next.groups.length)];
        const op = pick(8);
        if (op < 2 && g.items.length) to.items.splice(pick(to.items.length + 1), 0, ...g.items.splice(pick(g.items.length), 1));
        else if (op < 4) { if (!groupTree(next.groups, g).includes(to)) g.parent = to.id; }
        else if (op === 4) g.parent = undefined;
        else if (op === 5) { const gone = groupTree(next.groups, g); if (gone.length < next.groups.length) next.groups = next.groups.filter((x: any) => !gone.includes(x)); }
        else if (op === 6) { g.name = `R${round}n${k}`; g.icon = pick(2) ? 'i' + k : ''; if (g.items[0]) g.items[0].href = 'new' + k; }
        else { next.groups.push({ ...newGroup(`N${k}`), parent: pick(2) ? g.id : undefined, items: [{ ...newService(`New${k}`), href: 'n' }] }); next.groups = [...moveGroup(next.groups, g.id, pick(3))]; }
      }
      const text = publish(cfg, next);
      const norm = (x: any[]): any[] => x.map(([a, b, c]) => [a, b, norm(c).sort((p, q) => (p[0] < q[0] ? -1 : 1))]);
      const got = load(text, 'title: x\n');
      expect({ round, tree: norm(tree(got.groups)) }).toEqual({ round, tree: norm(tree(next.groups)) });
      const app = (e: any): void => Object.entries(e).forEach(([name, v]: [string, any]) => { if (Array.isArray(v)) v.forEach(app); else expect(v.app).toBe(name.startsWith('S') ? 'a' + name.slice(1) : undefined); });
      parse(text).forEach(app);
      const set = publish(cfg, next, 'settings.yaml'); const all = parse(set).layout ?? {};
      const check = (parent: string | undefined, at: any): void => childGroups(next.groups, parent).forEach((g) => { expect(at?.[g.name]?.own).toBe(own.get(g.id)); expect(at?.[g.name]?.icon).toBe(g.icon || undefined); check(g.id, at?.[g.name]); });
      check(undefined, all);
      expect(set.match(/own:/g) ?? []).toHaveLength(next.groups.filter((g: any) => own.has(g.id)).length);
      const seen = text.match(/# \S+/g) ?? [];
      expect(new Set(seen).size).toBe(seen.length);
    }
  }, 20000);
});

describe('helpers', () => {
  it('cloneGroup copies the whole tree with new ids and names, homepage finds groups by name alone', () => {
    const { groups } = load();
    const copy = cloneGroup(groups, groups[0], 'Copy');
    expect(tree(copy)).toEqual([['Copy', ['Plex', 'Jellyfin'], [['Arr (2)', ['Sonarr'], [['Deep (2)', ['Bazarr'], []]]]]]]);
    const all = [...groups, ...copy].flatMap((g: any) => [g.id, ...g.items.map((i: any) => i.id)]);
    expect(new Set(all).size).toBe(all.length);
  });

  it('nestGroup refuses circles and bookmarks', () => {
    const { groups } = load();
    const deep = groups.find((g: any) => g.name === 'Deep');
    expect(tree(nestGroup(groups, groups[0].id, deep.id))).toEqual(tree(groups));
    expect(tree(nestGroup(groups, groups[0].id, groups[0].id))).toEqual(tree(groups));
    const links = newGroup('Links', 'bookmark');
    expect(nestGroup([...groups, links], links.id, deep.id).at(-1)).toBe(links);
  });

  it('a group named like a layout option cannot become a nested group, but can leave one', () => {
    const { groups } = load();
    const infra = groups.find((g: any) => g.name === 'Infra'); const arr = groups.find((g: any) => g.name === 'Arr');
    infra.name = 'icon'; arr.name = 'style';
    expect(nestGroup(groups, infra.id, groups[0].id).find((g) => g.id === infra.id)!.parent).toBeUndefined();
    expect(nestGroup(groups, arr.id).find((g) => g.id === arr.id)!.parent).toBeUndefined();
    infra.name = 'Icon';
    expect(nestGroup(groups, infra.id, groups[0].id).find((g) => g.id === infra.id)!.parent).toBe(groups[0].id);
  });

  it('moveGroup sorts within one level', () => {
    const { groups } = load();
    const names = (gs: readonly any[]) => tree([...gs]).map((g) => g[0]);
    expect(names(moveGroup(groups, groups.find((g: any) => g.name === 'Infra').id, 0))).toEqual(['Infra', 'Media']);
    expect(names(moveGroup(groups, groups[0].id, 1))).toEqual(['Infra', 'Media']);
  });
});
