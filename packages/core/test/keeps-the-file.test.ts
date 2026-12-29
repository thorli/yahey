import { describe, expect, it } from 'vitest';
import { applyImportBatch, buildAll, comparableText, diffLines, emptyConfig, entryIds, joinLayout, nestGroup, patchGroup, patchYaml } from '../src';
import type { Config, Service } from '../src';
import { t } from './helpers';

/* One edit in the model, carried over to the files as publishing does it */
const load = (files: Record<string, string>) => applyImportBatch(emptyConfig(), Object.entries(files).map(([name, text]) => ({ name, text })), t as never).cfg;
function edit(files: Record<string, string>, file: string, change: (cfg: Config) => void) {
  const cfg = load(files); const next = structuredClone(cfg);
  change(next);
  const gen = (buildAll(next) as Record<string, string>)[file];
  const ids = (cfg.snapIds as Record<string, string[][]>)?.[file];
  return patchYaml(cfg.raw[file]!, cfg.snap[file]!, gen, ids && { base: ids, gen: (entryIds(next) as Record<string, string[][]>)[file] });
}
const service = (cfg: Config, name: string) => cfg.groups.flatMap((g): Array<{ name: string }> => g.items).find((i) => i.name === name) as Service;
const kept = (text: string) => ({ text, preserved: true });

describe('an edit leaves alone what it does not concern', () => {
  it('an empty group', () => {
    const f = '# mine\n- Media:\n    - Sonarr:\n        href: http://a   # link\n        custom: 1\n- Later:\n';
    expect(edit({ 'services.yaml': f }, 'services.yaml', (c) => { service(c, 'Sonarr').href = 'http://b'; })).toEqual(kept(f.replace('http://a', 'http://b')));
  });

  it('a service without fields next to a nested group', () => {
    const f = '- Media:\n    - Sub:\n        - A:\n            href: http://a # c\n    - Empty:\n        custom: 1\n';
    expect(edit({ 'services.yaml': f }, 'services.yaml', (c) => { service(c, 'A').href = 'http://b'; })).toEqual(kept(f.replace('http://a', 'http://b')));
  });

  it('a row without columns', () => {
    const f = '# mine\ntitle: Home   # t\ncustomKey: 1\nlayout:\n  Media:\n    style: row   # r\n';
    expect(edit({ 'services.yaml': '- Media:\n    - A:\n        href: http://a\n', 'settings.yaml': f }, 'settings.yaml', (c) => { c.settings.title = 'New'; })).toEqual(kept(f.replace('Home', 'New')));
  });

  it('a text that looks like a list or a mapping, and it stays a text when it is edited', () => {
    const f = "- G:\n    - A:\n        widget:\n          type: customapi # link\n          url: http://w\n          requestBody: '{\"query\": \"status\"}'\n    - B:\n        href: http://b\n        custom: 1\n";
    expect(edit({ 'services.yaml': f }, 'services.yaml', (c) => { service(c, 'B').href = 'http://c'; })).toEqual(kept(f.replace('http://b', 'http://c')));
    const w = "# w\n- greeting:\n    text: '[Home]' # t\n    text_size: xl\n";
    expect(edit({ 'widgets.yaml': w }, 'widgets.yaml', (c) => { c.infoWidgets[0].fields.find(([k]) => k === 'text')![1] = '[Lab]'; })).toEqual(kept(w.replace("'[Home]'", '"[Lab]"')));
  });

  it('a bookmark written as a mapping', () => {
    const f = '# top\n- Dev:\n    - GH:\n        - abbr: GH   # c\n          href: http://a\n    - Old:\n        href: http://b # o\n        abbr: OL\n';
    for (const [name, url] of [['GH', 'http://a'], ['Old', 'http://b']]) {
      expect(edit({ 'bookmarks.yaml': f }, 'bookmarks.yaml', (c) => { service(c, name).href = 'http://new'; })).toEqual(kept(f.replace(url, 'http://new')));
    }
  });

  it('a list item with a comma and a highlight rule without a level', () => {
    const w = '# w\n- resources:\n    disk:\n        - "/mnt/a, b" # d\n        - /\n    cpu: true\n';
    expect(edit({ 'widgets.yaml': w }, 'widgets.yaml', (c) => { c.infoWidgets[0].fields.find(([k]) => k === 'cpu')![1] = 'false'; })).toEqual(kept(w.replace('cpu: true', 'cpu: false')));
    const f = '- G:\n    - A:\n        href: http://a # c\n        widget:\n          type: x\n          highlight:\n            load:\n              numeric:\n                - when: gt\n                  value: 5\n';
    expect(edit({ 'services.yaml': f }, 'services.yaml', (c) => { service(c, 'A').href = 'http://b'; })).toEqual(kept(f.replace('http://a', 'http://b')));
  });

  it('the comments after a deleted entry', () => {
    const own = '- G:\n    - A:\n        href: http://a\n        # ping: a\n    # - Old:\n    #     href: http://old\n    - B:\n        href: http://b\n        # note\n\n# Second group\n- H:\n    - C:\n        href: http://c\n';
    expect(edit({ 'services.yaml': own }, 'services.yaml', (c) => { c.groups[0].items.splice(0, 1); }).text)
      .toBe('- G:\n    # - Old:\n    #     href: http://old\n    - B:\n        href: http://b\n        # note\n\n# Second group\n- H:\n    - C:\n        href: http://c\n');
    expect(edit({ 'services.yaml': own }, 'services.yaml', (c) => { c.groups.splice(0, 1); }).text).toBe('# Second group\n- H:\n    - C:\n        href: http://c\n');
  });

  it('Windows line ends without one at the end of the file', () => {
    const f = '- A:\r\n    - a:\r\n        href: http://a\r\n\r\n- B:\r\n    - b:\r\n        href: http://b';
    const r = edit({ 'services.yaml': f }, 'services.yaml', (c) => { c.groups.reverse(); });
    expect(r).toEqual(kept('- B:\r\n    - b:\r\n        href: http://b\r\n\r\n- A:\r\n    - a:\r\n        href: http://a'));
  });

  it('a field from an anchor can be cleared', () => {
    const f = '- G:\n    - A: &a\n        href: http://a\n        description: shared\n    - B:\n        <<: *a\n        icon: b.png # i\n';
    const r = edit({ 'services.yaml': f }, 'services.yaml', (c) => { service(c, 'B').description = ''; });
    expect(r.preserved).toBe(true);
    expect(r.text).toContain('icon: b.png # i');
    const after = load({ 'services.yaml': r.text });
    expect([service(after, 'A').description, service(after, 'B').description, service(after, 'B').href]).toEqual(['shared', '', 'http://a']);
  });
  it('also where the entry has a value of its own for it', () => {
    const f = '- G:\n    - A: &a\n        href: http://a\n        description: shared\n    - B:\n        <<: *a\n        description: own\n        icon: b.png # i\n';
    const r = edit({ 'services.yaml': f }, 'services.yaml', (c) => { service(c, 'B').description = ''; });
    expect(r).toEqual(kept(f.replace('        description: own\n        icon: b.png # i\n', '        icon: b.png # i\n        description: ""\n')));
    expect(service(load({ 'services.yaml': r.text }), 'B').description).toBe('');
  });
  it('emptied options of the layout count as not set', () => {
    const files = { 'services.yaml': '- A:\n    - a:\n        href: http://a\n- B:\n    - b:\n        href: http://b\n', 'settings.yaml': 'layout:\n  A: &d\n    style: row\n    columns: 4\n    initiallyCollapsed: true\n  B:\n    <<: *d\n' };
    const r = edit(files, 'settings.yaml', (c) => { Object.assign(c.groups[1], { style: 'columns', columns: 3, initiallyCollapsed: null }); });
    expect(r.preserved).toBe(true);
    expect(load({ ...files, 'settings.yaml': r.text }).groups[1]).toMatchObject({ style: 'columns', columns: 3, initiallyCollapsed: null });
  });

  it('renaming an empty group', () => {
    const f = '# mine\n- Later:\n- Media:\n    - Sonarr:\n        href: http://a   # link\n        custom: 1\n';
    expect(edit({ 'services.yaml': f }, 'services.yaml', (c) => { c.groups[0].name = 'Soon'; })).toEqual(kept(f.replace('Later', 'Soon')));
  });

  it('a bookmark with its fields as separate list items', () => {
    const f = '# mine\n- G:\n    - T:\n        - abbr: T\n        - href: http://two\n    - U: # u\n        - href: http://u\n';
    const r = edit({ 'bookmarks.yaml': f }, 'bookmarks.yaml', (c) => { service(c, 'T').href = 'http://new'; });
    expect(service(load({ 'bookmarks.yaml': r.text }), 'T').href).toBe('http://new');
    expect(r.text).not.toContain('http://two');
    expect(r.text).toContain('    - U: # u\n');
  });
});

describe('a services and a bookmarks group of the same name', () => {
  const files = {
    'services.yaml': '- Media:\n    - A:\n        href: http://a\n- Infra:\n    - B:\n        href: http://b\n',
    'bookmarks.yaml': '- Media:\n    - C:\n        - href: http://c\n',
    'settings.yaml': 'layout:\n  Media:   # both\n    style: row\n    columns: 4\n    tab: Fun\n    iconsOnly: true\n    useEqualHeights: true\n  Infra:\n    columns: 2\n',
  };
  it('share the layout: both read it, and it survives when one is moved or deleted', () => {
    expect(load(files).groups.filter((g) => g.name === 'Media').map((g) => [g.kind, g.style, g.columns, g.tab])).toEqual([['service', 'row', 4, 'Fun'], ['bookmark', 'row', 4, 'Fun']]);
    const media = files['settings.yaml'].slice(files['settings.yaml'].indexOf('  Media'), files['settings.yaml'].indexOf('  Infra'));
    const moved = edit(files, 'settings.yaml', (c) => { c.groups.push(c.groups.splice(0, 1)[0]); });
    expect(moved.preserved).toBe(true);
    expect(moved.text).toContain(media);
    const gone = edit(files, 'settings.yaml', (c) => { c.groups = c.groups.filter((g) => !(g.kind === 'service' && g.name === 'Media')); });
    expect(gone.text).toContain('    style: row\n    columns: 4\n    tab: Fun\n    iconsOnly: true\n');
  });
  it('a group renamed or moved to join another takes over its entry, which stays as it is', () => {
    const media = '  Media:   # both\n    style: row\n    columns: 4 # wide\n    zone: 1\n';
    const two = { 'services.yaml': files['services.yaml'], 'bookmarks.yaml': '- Other:\n    - C:\n        - href: http://c\n', 'settings.yaml': `layout:\n  Other:\n    columns: 2\n${media}  Infra:\n    columns: 2\n` };
    const r = edit(two, 'settings.yaml', (c) => { const g = c.groups.find((x) => x.name === 'Other')!; c.groups = joinLayout(patchGroup(c.groups, g.id, { name: 'Media' }), g.id); });
    expect(r).toEqual(kept(`layout:\n${media}  Infra:\n    columns: 2\n`));
    const cfg = load({ ...two, 'services.yaml': '- P:\n    - Other:\n        - A:\n            href: http://a\n' });
    const out = nestGroup(cfg.groups, cfg.groups.find((g) => g.parent)!.id);
    expect(out.filter((g) => g.name === 'Other').map((g) => [g.kind, g.columns])).toEqual([['bookmark', 2], ['service', 2]]);
  });
  it('no warning about the groups nested in one of them', () => {
    const r = applyImportBatch(emptyConfig(), Object.entries({ ...files, 'services.yaml': '- Media:\n    - Sub:\n        - A:\n            href: http://a\n', 'settings.yaml': 'layout:\n  Media:\n    Sub:\n      columns: 2\n' }).map(([name, text]) => ({ name, text })), t as never);
    expect(r.msgs.filter((m) => m.level === 'warn')).toEqual([]);
    expect(r.cfg.groups.find((g) => g.name === 'Sub')!.columns).toBe(2);
  });
});

it('the order of groups named like numbers counts as a change', () => {
  expect(comparableText('settings.yaml', 'layout:\n  "2025":\n  "2024":\n')).not.toBe(comparableText('settings.yaml', 'layout:\n  "2024":\n  "2025":\n'));
});

it('two large texts without anything in common are compared without a huge table', () => {
  const lines = (p: string) => Array.from({ length: 20_000 }, (_, i) => p + i).join('\n');
  const start = Date.now();
  const d = diffLines(lines('a'), lines('b'));
  expect([d.length, d[0].type, d[39_999].type]).toEqual([40_000, 'del', 'add']);
  expect(Date.now() - start).toBeLessThan(2000);
});
