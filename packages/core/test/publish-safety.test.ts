import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { applyImportBatch, buildAll, emptyConfig, entryIds, moveItems, newGroup, newService, patchYaml, q } from '../src';
import { t } from './helpers';

/** Read the files, change the model, carry the change over to the original file */
function run(files: Record<string, string>, file: string, mutate: (cfg: any) => void) {
  const entries = Object.entries(files).map(([name, text]) => ({ name, text }));
  const { cfg } = applyImportBatch(emptyConfig() as never, entries, t as never) as { cfg: any };
  const next = JSON.parse(JSON.stringify(cfg));
  mutate(next);
  const gen = (buildAll(next) as Record<string, string>)[file];
  const ids = entryIds(next)[file] && { base: cfg.snapIds[file], gen: entryIds(next)[file] };
  return { gen, ...patchYaml(cfg.raw[file], cfg.snap[file], gen, ids) };
}
const SERVICES = '- Media:\n    - Sonarr:\n        href: http://a\n- Infra:\n    - Pi:\n        href: http://b\n';
const svc = (cfg: any, group = 0, item = 0) => cfg.groups[group].items[item];

describe('publishing keeps the file when the model sees less than the file holds', () => {
  it('settings.yaml without a layout block keeps comments and unknown keys', () => {
    const r = run({ 'services.yaml': SERVICES, 'settings.yaml': '# my settings\ntitle: Home   # title\nlogpath: /logs\n' }, 'settings.yaml', (c) => { c.settings.title = 'New'; });
    expect(r.preserved).toBe(true);
    expect(r.text).toBe('# my settings\ntitle: New   # title\nlogpath: /logs\n');
  });

  it('groups in another order than the layout stay in the order of the file', () => {
    const r = run({ 'services.yaml': '# keep\n' + SERVICES, 'settings.yaml': 'layout:\n  Infra:\n  Media:\n' }, 'services.yaml', (c) => { c.groups.find((g: any) => g.name === 'Media').items[0].href = 'http://NEW'; });
    expect(r.preserved).toBe(true);
    expect(r.text).toBe(('# keep\n' + SERVICES).replace('http://a', 'http://NEW'));
  });

  it('a multi-line text elsewhere in the file does not cost the comments', () => {
    const src = '# top\n- Media:\n    - Sonarr:\n        description: >\n          long\n          text\n        href: http://a   # link\n';
    const r = run({ 'services.yaml': src }, 'services.yaml', (c) => { svc(c).href = 'http://NEW'; });
    expect(r.preserved).toBe(true);
    expect(r.text).toBe(src.replace('http://a', 'http://NEW'));
  });

  it('a nested group stays in the file untouched', () => {
    const src = '- G:\n    - A:\n        href: http://a\n    - Sub:\n        - B:\n            href: http://b\n';
    const r = run({ 'services.yaml': src }, 'services.yaml', (c) => { svc(c).href = 'http://NEW'; });
    expect(r.preserved).toBe(true);
    expect(r.text).toBe(src.replace('http://a', 'http://NEW'));
  });

  it.each([
    ['headerStyle: underlined', (c: any) => { c.settings.headerStyle = 'boxed'; }, 'headerStyle: boxed'],
    ['fullWidth: false', (c: any) => { c.settings.fullWidth = true; }, 'fullWidth: true'],
  ])('a default the file spells out (%s) is changed in place', (line, mutate, want) => {
    const src = `# c\n${line}   # why\nlogpath: /logs\nlayout:\n  Media:\n  Infra:\n`;
    const r = run({ 'services.yaml': SERVICES, 'settings.yaml': src }, 'settings.yaml', mutate);
    expect(r.preserved).toBe(true);
    expect(r.text).toBe(src.replace(line, want));
  });

  it('an empty key in the file gets its value instead of a second key', () => {
    const src = '- Media:\n    - Sonarr:\n        href:   # todo\n        ping: host\n';
    const r = run({ 'services.yaml': src }, 'services.yaml', (c) => { svc(c).href = 'http://a'; });
    expect(r.preserved).toBe(true);
    expect(parse(r.text)[0].Media[0].Sonarr).toEqual({ href: 'http://a', ping: 'host' });
    expect(r.text).toContain('# todo');
  });

  it('a single widget under widgets: stays a list', () => {
    const src = '- Media:\n    - Sonarr:\n        widgets:\n            - type: sonarr   # one\n              url: http://s\n              key: k\n';
    const r = run({ 'services.yaml': src }, 'services.yaml', (c) => { svc(c).widgets[0].fields.find((f: string[]) => f[0] === 'url')[1] = 'http://NEW'; });
    expect(r.preserved).toBe(true);
    expect(r.text).toBe(src.replace('http://s', 'http://NEW'));
  });

  it('a requestBody with several keys is written back as valid YAML', () => {
    const src = '- Media:\n    - Api:\n        href: http://a\n        widget:\n            type: customapi\n            url: http://x\n            requestBody:\n                user: admin\n                pass: secret\n';
    const r = run({ 'services.yaml': src }, 'services.yaml', (c) => { svc(c).href = 'http://NEW'; });
    expect(r.preserved).toBe(true);
    expect(parse(r.gen)[0].Media[0].Api.widget.requestBody).toEqual({ user: 'admin', pass: 'secret' });
  });

  it('a byte order mark at the start is read and kept', () => {
    const r = run({ 'services.yaml': '\uFEFF' + SERVICES }, 'services.yaml', (c) => { svc(c).href = 'http://NEW'; });
    expect(r.preserved).toBe(true);
    expect(r.text).toBe('\uFEFF' + SERVICES.replace('http://a', 'http://NEW'));
  });

  it('a services and a bookmarks group of the same name give one layout entry', () => {
    const r = run({ 'services.yaml': SERVICES, 'bookmarks.yaml': '- Media:\n    - Docs:\n        - href: http://d\n', 'settings.yaml': 'title: a\n' }, 'settings.yaml', (c) => { c.settings.title = 'x'; });
    expect(Object.keys(parse(r.gen).layout)).toEqual(['Media', 'Infra']);
  });

  it('info widget options nested two levels keep every level', () => {
    const src = '- a:\n    b:\n        c:\n            d: 1\n        list: [x, y]\n    e: 2\n';
    const r = run({ 'widgets.yaml': src }, 'widgets.yaml', (c) => { c.infoWidgets[0].fields.find((f: string[]) => f[0] === 'b.c.d')[1] = '9'; });
    expect(parse(r.text)).toEqual([{ a: { b: { c: { d: 9 }, list: ['x', 'y'] }, e: 2 } }]);
  });
});

describe('q: what is written reads back as the same text', () => {
  it.each(['Server:', '[WIP]', '[a] and [b]', '{x}', '{a} and {b}', '{"a": "b c"}', '0123', '1.10', '1e3', '0x1F', '+5', '.5', 'True', 'yes', 'a: b', 'plain text', '8080', '-3', '1.5', 'http://host:8080/x#y'])('%s', (s) => {
    expect(parse(`k: ${q(s, true)}`)).toEqual({ k: /^(8080|-3|1\.5)$/.test(s) ? Number(s) : s });
  });
  it('keeps plain numbers and booleans bare', () => {
    expect([q('8080'), q('1.5'), q('true'), q('false')]).toEqual(['8080', '1.5', 'true', 'false']);
  });
  it('lets a real list through for widget options, but not a broken one', () => {
    expect(q('[a, b]')).toBe('[a, b]');
    expect(parse(`k: ${q('[a] and [b]')}`)).toEqual({ k: '[a] and [b]' });
  });
});

describe('moving between groups and emptying a group keep what the model does not know', () => {
  const SRC = `- Media:
    # films
    - Plex:
        href: http://plex
        zone: media   # k8s
        note: plex

    # series
    - Sonarr:
        href: http://sonarr
        note: sonarr
- Infra:
    - Pi:
        href: http://pi
        note: pihole
`;
  const edit = (src: string, mutate: (cfg: any) => void) => {
    const r = run({ 'services.yaml': src }, 'services.yaml', mutate);
    expect(r.preserved).toBe(true);
    return { text: r.text, data: parse(r.text) };
  };
  const move = (c: any, from: number, item: number, to: number, at = 0) => c.groups[to].items.splice(at, 0, ...c.groups[from].items.splice(item, 1));

  it('a moved service takes its unknown keys and comments along', () => {
    const { text } = edit(SRC, (c) => move(c, 0, 1, 1, 1));
    expect(text).toBe(`- Media:
    # films
    - Plex:
        href: http://plex
        zone: media   # k8s
        note: plex
- Infra:
    - Pi:
        href: http://pi
        note: pihole
    # series
    - Sonarr:
        href: http://sonarr
        note: sonarr
`);
  });

  it('moved and edited in one step', () => {
    const { data } = edit(SRC, (c) => { c.groups[0].items[0].href = 'http://new'; move(c, 0, 0, 1); });
    expect(data[1].Infra[0]).toEqual({ Plex: { href: 'http://new', zone: 'media', note: 'plex' } });
  });

  it('moved and renamed in one step', () => {
    const { data } = edit(SRC, (c) => { c.groups[0].items[0].name = 'Films'; move(c, 0, 0, 1); });
    expect(data[1].Infra[0]).toEqual({ Films: { href: 'http://plex', zone: 'media', note: 'plex' } });
  });

  it('two services swapped between groups do not mix up their keys', () => {
    const { data } = edit(SRC, (c) => { move(c, 0, 0, 1); move(c, 1, 1, 0); });
    expect(data[0].Media[0]).toEqual({ Pi: { href: 'http://pi', note: 'pihole' } });
    expect(data[1].Infra).toEqual([{ Plex: { href: 'http://plex', zone: 'media', note: 'plex' } }]);
  });

  it('moved into a new group, the old group is deleted', () => {
    const { text, data } = edit(SRC, (c) => {
      c.groups.push({ ...c.groups[0], id: 'n', name: 'New', items: c.groups[0].items }, { ...c.groups[0], id: 'm', name: 'More', items: [] });
      c.groups.splice(0, 1);
    });
    expect(data.find((g: any) => g.New).New).toEqual(parse(SRC)[0].Media);
    expect(text).toContain('# films');
    expect(text).toContain('# series');
  });

  it('moved into a group that was empty', () => {
    const { text, data } = edit(SRC + '- Empty:\n    []\n', (c) => { move(c, 0, 0, 2); move(c, 0, 0, 2, 1); });
    expect(data[2].Empty).toEqual(parse(SRC)[0].Media);
    expect(data[0].Media).toEqual([]);
    expect(text).toContain('# films');
  });

  it('a file with another indentation and CRLF', () => {
    const src = '- A:\r\n  - x:\r\n      href: 1\r\n      note: x\r\n  - y:\r\n      href: 2\r\n- B:\r\n      - z:\r\n          href: 3\r\n';
    const { text } = edit(src, (c) => move(c, 0, 0, 1, 1));
    expect(text).toBe('- A:\r\n  - y:\r\n      href: 2\r\n- B:\r\n      - z:\r\n          href: 3\r\n      - x:\r\n          href: 1\r\n          note: x\r\n');
  });

  it('renaming one service while adding another keeps the unknown keys', () => {
    const { data } = edit(SRC, (c) => { c.groups[1].items[0].name = 'Pi-hole'; c.groups[1].items.push({ ...c.groups[1].items[0], id: 'n', name: 'New', href: 'http://n' }); });
    expect(data[1].Infra[0]).toEqual({ 'Pi-hole': { href: 'http://pi', note: 'pihole' } });
  });

  it('a copy in another group leaves the original alone', () => {
    const { data } = edit(SRC, (c) => c.groups[1].items.push({ ...c.groups[0].items[0], id: 'n' }));
    expect(data[0]).toEqual(parse(SRC)[0]);
    expect(data[1].Infra[1]).toEqual({ Plex: { href: 'http://plex' } });
  });

  it('bookmarks move with their unknown keys', () => {
    const src = '- A:\n    - x:\n        - href: http://x\n          extra: 1\n    - y:\n        - href: http://y\n- B:\n    - z:\n        - href: http://z\n';
    const r = run({ 'bookmarks.yaml': src }, 'bookmarks.yaml', (c) => move(c, 0, 0, 1));
    expect(r.preserved).toBe(true);
    expect(parse(r.text)[1].B[0]).toEqual({ x: [{ href: 'http://x', extra: 1 }] });
  });

  const NESTED = '- Media:\n    - Plex:\n        href: http://plex\n    # inside\n    - Sub:\n        - Deep:\n            href: http://deep\n- Infra:\n    - Pi:\n        href: http://pi\n';
  it.each([
    ['moved out', (c: any) => move(c, 0, 0, 2)],
    ['deleted', (c: any) => { c.groups[0].items = []; }],
  ])('last visible service %s: the nested group stays', (_, mutate) => {
    const { text, data } = edit(NESTED, mutate);
    expect(data[0]).toEqual({ Media: [{ Sub: [{ Deep: { href: 'http://deep' } }] }] });
    expect(text).toContain('# inside');
  });

  it('the only services of two groups swapped: no comment appears twice', () => {
    const { text, data } = edit('- A:\n    # cx\n    - x:\n        href: 1\n        note: x\n- B:\n    - y:\n        href: 2\n        note: y\n', (c) => { move(c, 0, 0, 1); move(c, 1, 1, 0); });
    expect(text.match(/# cx/g)).toHaveLength(1);
    expect(data).toEqual([{ A: [{ y: { href: 2, note: 'y' } }] }, { B: [{ x: { href: 1, note: 'x' } }] }]);
  });

  it('moved in front of a service with the same name: both keep their own keys', () => {
    const { data } = edit('- A:\n    - Pi:\n        href: 1\n        note: one\n    - z:\n        href: 3\n- B:\n    - Pi:\n        href: 2\n        note: two\n', (c) => move(c, 0, 0, 1));
    expect(data[1].B).toEqual([{ Pi: { href: 1, note: 'one' } }, { Pi: { href: 2, note: 'two' } }]);
  });

  it('the last known value of a service removed: the unknown keys stay', () => {
    const { data } = edit(SRC, (c) => { c.groups[1].items[0].href = ''; });
    expect(data[1].Infra).toEqual([{ Pi: { note: 'pihole' } }]);
  });

  it('the first known value added to a service that has only unknown keys', () => {
    const { data } = edit(SRC.replace('        href: http://pi\n', ''), (c) => { c.groups[1].items[0].href = 'http://pi'; });
    expect(data[1].Infra).toEqual([{ Pi: { note: 'pihole', href: 'http://pi' } }]);
  });

  it('moved, renamed and edited in one step', () => {
    const { data } = edit(SRC, (c) => { Object.assign(c.groups[0].items[0], { name: 'Films', href: 'http://new' }); move(c, 0, 0, 1); });
    expect(data[1].Infra[0]).toEqual({ Films: { href: 'http://new', zone: 'media', note: 'plex' } });
  });

  it('a new service next to a deleted one does not take over its keys or comments', () => {
    const { text, data } = edit(SRC, (c) => { c.groups[0].items.splice(1, 1, { ...newService('New'), href: 'http://n' }); });
    expect(data[0].Media[1]).toEqual({ New: { href: 'http://n' } });
    expect(text).not.toContain('# series');
  });

  it('a new group next to a deleted one does not take over its nested group', () => {
    const { data } = edit(NESTED, (c) => { c.groups.splice(0, 1, { ...newGroup('New'), items: [{ ...newService('S'), href: 'http://s' }] }); });
    expect(data[0]).toEqual({ New: [{ S: { href: 'http://s' } }] });
  });

  it('an import with new ids still finds the services by name', () => {
    const { data } = edit(SRC, (c) => { c.groups.forEach((g: any) => { g.id += 'x'; g.items.forEach((s: any) => { s.id += 'x'; }); }); c.groups[0].items[0].href = 'http://new'; });
    expect(data[0].Media[0]).toEqual({ Plex: { href: 'http://new', zone: 'media', note: 'plex' } });
  });

  it('three services moved at once keep their unknown keys and comments', () => {
    const src = ['A', 'B', 'C'].map((g) => `- ${g}:\n    - ${g}1:\n        href: http://${g}1\n    # about ${g}2\n    - ${g}2:\n        href: http://${g}2\n        note: ${g} # why\n`).join('') + '- D:\n    - D1:\n        href: http://D1\n';
    const { text, data } = edit(src, (c) => { c.groups = moveItems(c.groups, new Set([0, 1, 2].map((g) => svc(c, g, 1).id)), c.groups[3].id); });
    expect(data.map((g: any) => (Object.values(g)[0] as any[]).map((e) => Object.keys(e)[0]))).toEqual([['A1'], ['B1'], ['C1'], ['D1', 'A2', 'B2', 'C2']]);
    for (const g of ['A', 'B', 'C']) expect(text).toContain(`    # about ${g}2\n    - ${g}2:\n        href: http://${g}2\n        note: ${g} # why\n`);
  });

  it('ids that do not fit the text are ignored', () => {
    const base = '- A:\n    - x:\n        href: 1\n';
    const r = patchYaml(base + '        note: x\n', base, base.replace('1', '2'), { base: [['g', 'a', 'b']], gen: [] });
    expect(r.text).toBe(base.replace('1', '2') + '        note: x\n');
  });

  it('random moves, swaps, edits and deletions: every service keeps its own unknown key and comment', () => {
    let seed = 7; // fixed, so that a failure stays reproducible
    const pick = (n: number) => { seed = (seed * 1664525 + 1013904223) % 4294967296; return Math.floor((seed / 4294967296) * n); };
    const src = [0, 1, 2, 3].map((g) => `- G${g}:\n` + [0, 1, 2].map((i) => `    # c${g}${i}\n    - S${g}${i}:\n        href: http://${g}${i}\n        note: a${g}${i}\n`).join('')
      + '').join('');
    for (let round = 0; round < 400; round++) {
      let want: string[][] = [];
      const { text, data } = edit(src, (c) => {
        for (let k = 0; k < 1 + pick(12); k++) {
          const from = pick(4); const n = c.groups[from].items.length;
          if (!n) continue;
          const op = pick(8); const to = pick(4);
          if (op < 4) move(c, from, pick(n), to, pick(c.groups[to].items.length));
          else if (op === 4) c.groups[from].items[pick(n)].href = 'http://new' + k;
          else if (op === 5) c.groups[from].items.splice(pick(n), 1);
          else if (op === 6) { const it = c.groups[from].items[pick(n)]; if (it.name.startsWith('S')) it.name = it.name.replace(/^S/, 'Renamed'); it.href = 'http://both' + k; }
          else c.groups[to].items.splice(pick(c.groups[to].items.length + 1), 0, { ...c.groups[from].items[0], id: `n${k}`, name: `New${k}`, href: `http://n${k}` });
        }
        want = c.groups.map((g: any) => g.items.map((s: any) => s.name + ' ' + s.href));
      });
      const got = data.map((g: any) => (Object.values(g)[0] as any[]).map((e) => Object.entries(e)[0] as [string, any]));
      got.forEach((g: [string, any][], i: number) => {
        const services = g;
        expect(services.map(([n, v]) => n + ' ' + v.href)).toEqual(want[i]);
        for (const [n, v] of services) expect(v.note).toBe(n.startsWith('New') ? undefined : 'a' + n.slice(-2));
      });
      /* the comment above the first entry of a group may stay with the group, the others move along; none appears twice */
      const seen = text.match(/# c\d\d/g) ?? [];
      expect(new Set(seen).size).toBe(seen.length);
      for (const [n] of got.flat()) if (/^(S|Renamed)\d[12]$/.test(n)) expect(text).toMatch(new RegExp(`# c${n.slice(-2)}\\n(\\s*#.*\\n)*\\s*- ${n}:`));
    }
  }, 30_000); // 400 rounds take 3 s alone, longer next to other work
});
