import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { applyImportBatch, buildAll, cloneItem, emptyConfig, newService, patchYaml } from '../src';
import { diffFlat, flatten, readFixtures, t } from './helpers';

const entries = readFixtures();
const load = () => {
  const { cfg } = applyImportBatch(emptyConfig() as never, entries, t as never) as { cfg: any };
  return cfg;
};
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const comments = (s: string) => s.split('\n').filter((l) => /^\s*#/.test(l)).map((l) => l.trim());

/** Apply a change to the model and carry it over to the original file */
function run(file: string, mutate: (cfg: any) => void) {
  const cfg = load();
  const raw: string = cfg.raw[file];
  const base: string = cfg.snap[file];
  const next = clone(cfg);
  mutate(next);
  const gen = (buildAll(next) as Record<string, string>)[file];
  const r = patchYaml(raw, base, gen);
  return { raw, base, gen, out: r.text, preserved: r.preserved };
}

/** Everything from gen is in the result; in addition only what was already in the original may be there */
function expectMatches(x: { raw: string; gen: string; out: string }) {
  const d = diffFlat(flatten(x.gen), flatten(x.out));
  expect(d.missing).toEqual([]);
  expect(d.changed).toEqual([]);
  const orig = flatten(x.raw);
  expect(d.added.filter((a) => !orig.has(a.split(' = ')[0]))).toEqual([]);
}

const svc = (cfg: any) => cfg.groups.filter((g: any) => g.kind === 'service');
const lineDiff = (a: string, b: string) => {
  const A = a.split('\n'); const B = b.split('\n');
  return { removed: A.filter((l) => !B.includes(l)), added: B.filter((l) => !A.includes(l)) };
};

describe('patchYaml: unchanged', () => {
  it.each(['services.yaml', 'widgets.yaml', 'docker.yaml', 'settings.yaml'])('%s: byte for byte the same file', (name) => {
    const x = run(name, () => {});
    expect(x.out).toBe(x.raw);
    expect(x.preserved).toBe(true);
  });
});

describe('patchYaml: services.yaml', () => {
  it('change a value: exactly one line, all comments stay', () => {
    const x = run('services.yaml', (c) => { svc(c)[0].items[0].href = 'http://192.0.2.99'; });
    const d = lineDiff(x.raw, x.out);
    expect(d.removed).toEqual(['        href: http://192.0.2.1']);
    expect(d.added).toEqual(['        href: http://192.0.2.99']);
    expect(comments(x.out)).toEqual(comments(x.raw));
    expectMatches(x);
  });

  it('removing a value deletes only that line', () => {
    const x = run('services.yaml', (c) => { svc(c)[0].items[0].description = ''; });
    expect(lineDiff(x.raw, x.out)).toEqual({ removed: ['        description: Zentrale Proxy!Box'], added: [] });
    expect(comments(x.out)).toEqual(comments(x.raw));
    expectMatches(x);
  });

  it('add an entry: it is in the right place, the rest unchanged', () => {
    const x = run('services.yaml', (c) => { const g = svc(c)[0]; g.items.splice(1, 0, { ...newService('Neu'), href: 'http://neu' }); });
    const d = lineDiff(x.raw, x.out);
    expect(d.removed).toEqual([]);
    expect(d.added).toEqual(['    - Neu:', '        href: http://neu']);
    expect(comments(x.out)).toEqual(comments(x.raw));
    expectMatches(x);
    const lines = x.out.split('\n');
    expect(lines.indexOf('    - Neu:')).toBeGreaterThan(lines.indexOf('    - Proxy!Box:'));
    expect(lines.indexOf('    - Neu:')).toBeLessThan(lines.indexOf('    - Dateiablage:'));
  });

  it('delete an entry: together with the comment above it, neighbors stay', () => {
    const x = run('services.yaml', (c) => { svc(c)[0].items.splice(0, 1); });
    expect(x.out).not.toContain('Proxy!Box:');
    expect(x.out).toContain('Dateiablage:');
    expectMatches(x);
    expect(comments(x.out).length).toBeGreaterThan(0);
  });

  it('rename an entry: comments inside the entry stay', () => {
    const x = run('services.yaml', (c) => { svc(c)[0].items[0].name = 'Router'; });
    const d = lineDiff(x.raw, x.out);
    expect(d.removed).toEqual(['    - Proxy!Box:']);
    expect(d.added).toEqual(['    - Router:']);
    expect(comments(x.out)).toEqual(comments(x.raw));
    expectMatches(x);
  });

  it('move an entry: comments move along', () => {
    const x = run('services.yaml', (c) => { const g = svc(c)[0]; g.items = [g.items[1], g.items[0], ...g.items.slice(2)]; });
    expectMatches(x);
    expect([...comments(x.out)].sort()).toEqual([...comments(x.raw)].sort());
    expect(x.out.indexOf('Dateiablage:')).toBeLessThan(x.out.indexOf('Proxy!Box:'));
    const hint = x.out.indexOf('# Hinweis: Ohne Anmeldung');
    expect(hint).toBeGreaterThan(x.out.indexOf('Proxy!Box:'));
  });

  it('duplicate an entry', () => {
    const x = run('services.yaml', (c) => { const g = svc(c)[0]; g.items.splice(1, 0, cloneItem(g.items[0], 'Proxy!Box (2)')); });
    expect(x.out).toContain('- Proxy!Box (2):');
    expectMatches(x);
    expect(comments(x.out)).toEqual(comments(x.raw));
  });

  it('add and delete a group', () => {
    const add = run('services.yaml', (c) => {
      c.groups.push({ ...clone(svc(c)[0]), id: 'zz', name: 'Neue Gruppe', items: [{ ...newService('Eins'), href: 'http://eins' }] });
    });
    expect(add.out.startsWith(add.raw.trimEnd())).toBe(true);
    expect(add.out).toContain('- Neue Gruppe:');
    expectMatches(add);
    const del = run('services.yaml', (c) => { c.groups.splice(c.groups.findIndex((g: any) => g.kind === 'service'), 1); });
    expect(del.out).not.toContain('- 🌐 Server & Dienste:');
    expectMatches(del);
  });

  it('rename a group', () => {
    const x = run('services.yaml', (c) => { svc(c)[0].name = 'Netz'; });
    expect(lineDiff(x.raw, x.out)).toEqual({ removed: ['- 🌐 Server & Dienste:'], added: ['- Netz:'] });
    expectMatches(x);
  });

  it('change and add a widget field, comments in the widget stay', () => {
    const x = run('services.yaml', (c) => {
      const w = svc(c)[0].items[1].widgets[0];
      w.fields = w.fields.map(([k, v]: [string, string]) => (k === 'username' ? [k, 'admin'] : [k, v]));
      w.fields.push(['extra', 'x']);
    });
    expect(x.out).toContain('username: admin');
    expect(x.out).toContain('extra: x');
    expect(comments(x.out)).toEqual(comments(x.raw));
    expectMatches(x);
  });

  it('unknown keys are preserved', () => {
    const cfg = load();
    const raw = cfg.raw['services.yaml'].replace('        icon: traefik.png\n', '        icon: traefik.png\n        weight: 7\n');
    const base = cfg.snap['services.yaml'];
    const next = clone(cfg);
    svc(next)[0].items[0].href = 'http://neu';
    const r = patchYaml(raw, base, (buildAll(next) as Record<string, string>)['services.yaml']);
    expect(r.text).toContain('        weight: 7');
    expect(r.text).toContain('href: http://neu');
  });
});

describe('patchYaml: other files', () => {
  it('widgets.yaml: change a value', () => {
    const cfg = load();
    const w = cfg.infoWidgets[0];
    const x = run('widgets.yaml', (c) => { c.infoWidgets[0].fields = [...c.infoWidgets[0].fields, ['zusatz', '1']]; });
    expect(x.out).toContain('zusatz: 1');
    expect(comments(x.out)).toEqual(comments(x.raw));
    expectMatches(x);
    void w;
  });

  it('settings.yaml: change the title, the rest stays', () => {
    const x = run('settings.yaml', (c) => { c.settings.title = 'Anders'; });
    expect(x.out).toContain('title: Anders');
    expect(comments(x.out)).toEqual(comments(x.raw));
    expectMatches(x);
  });

  it('settings.yaml: moving a group changes the order in layout', () => {
    const x = run('settings.yaml', (c) => { const i = c.groups.findIndex((g: any) => g.kind === 'service'); const [g] = c.groups.splice(i, 1); c.groups.push(g); });
    expectMatches(x);
    const order = (s: string) => Object.keys(parse(s).layout);
    expect(order(x.out)).not.toEqual(order(x.raw));
    expect(order(x.out).filter((n) => order(x.gen).includes(n))).toEqual(order(x.gen));
    expect(comments(x.out).sort()).toEqual(comments(x.raw).sort());
  });

  it('docker.yaml: add a server', () => {
    const x = run('docker.yaml', (c) => { c.dockerServers.push({ ...c.dockerServers[0], name: 'zweiter', mode: 'socket', socket: '/var/run/docker.sock' }); });
    expect(x.out).toContain('zweiter:');
    expectMatches(x);
    expect(comments(x.out)).toEqual(comments(x.raw));
  });
});

describe('patchYaml: special cases', () => {
  it('Windows line endings stay', () => {
    const base = '- A:\n    - x:\n        href: a\n';
    const orig = base.replace(/\n/g, '\r\n');
    const gen = base.replace('href: a', 'href: b');
    const r = patchYaml(orig, base, gen);
    expect(r.text).toBe(orig.replace('href: a', 'href: b'));
  });

  it('file with two-space indentation instead of four', () => {
    const orig = '# Kopf\n- A:\n  - x:\n      href: a   # alt\n  - y:\n      href: c\n';
    const base = '- A:\n    - x:\n        href: a\n    - y:\n        href: c\n';
    const gen = '- A:\n    - x:\n        href: a\n    - z:\n        href: d\n    - y:\n        href: c\n';
    const r = patchYaml(orig, base, gen);
    expect(r.text).toBe('# Kopf\n- A:\n  - x:\n      href: a   # alt\n  - z:\n      href: d\n  - y:\n      href: c\n');
  });

  it('broken original file: the generated text is used', () => {
    const r = patchYaml('a: [1,\n', 'a: 1\n', 'a: 2\n');
    expect(r).toEqual({ text: 'a: 2\n', preserved: false });
  });

  it('original without content: the generated text goes below the comments', () => {
    expect(patchYaml('# nur Kommentar\n', '[]\n', '- A:\n    []\n')).toEqual({ text: '# nur Kommentar\n- A:\n    []\n', preserved: true });
    expect(patchYaml('', '[]\n', '- A:\n    []\n').preserved).toBe(false);
  });
});

describe('patchYaml: exact output on small examples', () => {
  const base = '- A:\n    - x:\n        href: 1\n\n    - y:\n        href: 2\n\n    - z:\n        href: 3\n';
  const orig = '# Kopf\n- A:\n    - x:\n        href: 1\n\n    # warum y\n    - y:\n        href: 2   # alt\n        weight: 9\n\n    - z:\n        href: 3\n';

  it('delete in the middle: the comment above goes along, gaps stay', () => {
    const r = patchYaml(orig, base, '- A:\n    - x:\n        href: 1\n\n    - z:\n        href: 3\n');
    expect(r.text).toBe('# Kopf\n- A:\n    - x:\n        href: 1\n\n    - z:\n        href: 3\n');
  });

  it('move: an entry with a comment and an unknown key moves as a whole', () => {
    const g = '- A:\n    - x:\n        href: 1\n\n    - z:\n        href: 3\n\n    - y:\n        href: 2\n';
    const r = patchYaml(orig, base, g);
    expect(r.text).toBe('# Kopf\n- A:\n    - x:\n        href: 1\n\n    - z:\n        href: 3\n\n    # warum y\n    - y:\n        href: 2   # alt\n        weight: 9\n');
  });

  it('add at the end and at the beginning', () => {
    const g = '- A:\n    - w:\n        href: 0\n\n    - x:\n        href: 1\n\n    - y:\n        href: 2\n\n    - z:\n        href: 3\n\n    - q:\n        href: 4\n';
    const r = patchYaml(orig, base, g);
    expect(r.text).toBe('# Kopf\n- A:\n    - w:\n        href: 0\n\n    - x:\n        href: 1\n\n    # warum y\n    - y:\n        href: 2   # alt\n        weight: 9\n\n    - z:\n        href: 3\n\n    - q:\n        href: 4\n');
  });

  it('changing a value keeps the comment at the end of the line', () => {
    const g = base.replace('href: 2', 'href: 22');
    expect(patchYaml(orig, base, g).text).toBe(orig.replace('href: 2   # alt', 'href: 22   # alt'));
  });

  it('change a key when a mapping becomes empty or its kind changes', () => {
    const o = 'a:\n  b: 1  # eins\n  c: 2\n';
    const r1 = patchYaml(o, 'a:\n    b: 1\n    c: 2\n', 'a:\n    b: 1\n    c:\n        d: 3\n');
    expect(r1.text).toBe('a:\n  b: 1  # eins\n  c:\n      d: 3\n');
    const r2 = patchYaml(o, 'a:\n    b: 1\n    c: 2\n', 'a: x\n');
    expect(r2.text).toBe('a: x\n');
  });

  it('keeps the blank lines between sections when a key goes or comes', () => {
    const orig = 'title: A\n\ntheme: dark\ncolor: red\n\n# keys\nproviders:\n  x: 1\n\nlayout: 2\n';
    const base = 'title: A\ntheme: dark\ncolor: red\nproviders:\n  x: 1\nlayout: 2\n';
    expect(patchYaml(orig, base, base.replace('color: red\n', '')).text).toBe(orig.replace('color: red\n', ''));
    expect(patchYaml(orig, base, base.replace('theme: dark\n', '')).text).toBe(orig.replace('theme: dark\n', ''));
    expect(patchYaml(orig, base, base.replace('color: red\n', 'color: red\nfont: plex\n')).text).toBe(orig.replace('color: red\n', 'color: red\nfont: plex\n'));
  });
});

describe('patchYaml: random changes', () => {
  /* Fixed seed so that a failure stays reproducible */
  const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

  it.each(['services.yaml', 'widgets.yaml'])('%s: result is always valid and equal to the generated text', (file) => {
    const rnd = rng(42);
    const pick = (n: number) => Math.floor(rnd() * n);
    for (let round = 0; round < 150; round++) {
      const x = run(file, (c) => {
        for (let k = 0; k < 1 + pick(3); k++) {
          if (file === 'widgets.yaml') {
            const ws = c.infoWidgets;
            const op = pick(4);
            if (op === 0 && ws.length) ws[pick(ws.length)].fields.push(['f' + pick(99), String(pick(99))]);
            else if (op === 1 && ws.length > 1) ws.splice(pick(ws.length), 1);
            else if (op === 2 && ws.length > 1) { const [w] = ws.splice(pick(ws.length), 1); ws.splice(pick(ws.length + 1), 0, w); }
            else if (ws.length) ws.splice(pick(ws.length), 0, { ...clone(ws[pick(ws.length)]), id: 'n' + round });
            continue;
          }
          const gs = svc(c);
          const g = gs[pick(gs.length)];
          const op = pick(8);
          if (op === 0 && g.items.length) g.items[pick(g.items.length)].href = 'http://x' + pick(999);
          else if (op === 1 && g.items.length > 1) g.items.splice(pick(g.items.length), 1);
          else if (op === 2 && g.items.length > 1) { const [it] = g.items.splice(pick(g.items.length), 1); g.items.splice(pick(g.items.length + 1), 0, it); }
          else if (op === 3) g.items.splice(pick(g.items.length + 1), 0, { ...newService('N' + round + k), href: 'http://n' });
          else if (op === 4 && g.items.length) g.items[pick(g.items.length)].name = 'R' + round + k;
          else if (op === 5 && gs.length > 1) c.groups.splice(c.groups.indexOf(g), 1);
          else if (op === 6 && gs.length > 1) { const i = c.groups.indexOf(g); const [mv] = c.groups.splice(i, 1); c.groups.splice(pick(c.groups.length + 1), 0, mv); }
          else if (op === 7) g.name = 'G' + round + k;
        }
      });
      const d = diffFlat(flatten(x.gen), flatten(x.out));
      expect({ round, ...d }).toEqual({ round, missing: [], added: [], changed: [] });
      expect(x.preserved).toBe(true);
    }
  }, 30_000); // 150 rounds, close to the default limit when other programs run
});
