import { describe, expect, it } from 'vitest';
import { applyImportBatch, buildAll, emptyConfig, moveGroup, moveItems, patchIds, patchYaml, removeItems } from '../src';
import type { Config } from '../src';
import { t } from './helpers';

const load = (name: string, text: string) => applyImportBatch(emptyConfig(), [{ name, text }], t).cfg;
const patch = (cfg: Config, name: string) => patchYaml(cfg.raw[name], cfg.snap[name], (buildAll(cfg) as Record<string, string>)[name], patchIds(cfg, name));

describe('what the patch cannot keep', () => {
  it('a one-line mapping with an unknown key is reported as not preserved', () => {
    const cfg = load('proxmox.yaml', 'pve: {url: http://a, token: x, secret: s, extra: 1}\n');
    cfg.proxmoxNodes[0].url = 'http://b';
    expect(patch(cfg, 'proxmox.yaml').preserved).toBe(false);
  });
  it('without one it is preserved', () => {
    const cfg = load('proxmox.yaml', '# mine\npve: {url: http://a, token: x, secret: s}\n');
    cfg.proxmoxNodes[0].url = 'http://b';
    const r = patch(cfg, 'proxmox.yaml');
    expect(r.preserved).toBe(true);
    expect(r.text).toContain('# mine');
  });
  it('the comment of a group goes with the moved entry when the others are deleted', () => {
    const cfg = load('services.yaml', '- Media:\n    # note\n    - A:\n        href: http://a\n    - B:\n        href: http://b\n- Other:\n    - C:\n        href: http://c\n');
    const [media, other] = cfg.groups;
    const [a, b] = media.items.map((i) => i.id);
    cfg.groups = removeItems(moveItems(cfg.groups, new Set([a]), other.id), new Set([b]));
    expect(patch(cfg, 'services.yaml').text).toContain('# note');
  });
});

describe('layout in settings.yaml', () => {
  const services = ['A', 'B', 'C'].map((n) => `- ${n}:\n    - x${n}:\n        href: http://x\n`).join('');
  const both = (settings: string) => applyImportBatch(emptyConfig(), [{ name: 'services.yaml', text: services }, { name: 'settings.yaml', text: settings }], t).cfg;
  const names = (settings: string) => both(settings).groups.map((g) => g.name);

  it('a tab on a group the layout does not list keeps the order of the dashboard', () => {
    const cfg = both('layout:\n  A:\n    columns: 4 # wide\n');
    cfg.groups[2].tab = 'T';
    const { text } = patch(cfg, 'settings.yaml');
    expect(names(text)).toEqual(['A', 'B', 'C']);
    expect(text).toContain('# wide');
  });
  it('a group moved in front of the listed ones stays there', () => {
    const cfg = both('layout:\n  A:\n    columns: 4\n');
    cfg.groups = [cfg.groups[2], cfg.groups[0], cfg.groups[1]];
    expect(names(patch(cfg, 'settings.yaml').text)).toEqual(['C', 'A', 'B']);
  });
  it('unlisted groups are not written as long as nothing depends on them', () => {
    const cfg = both('layout:\n  A:\n    columns: 4\n');
    cfg.groups[0].columns = 5;
    expect(patch(cfg, 'settings.yaml').text).toBe('layout:\n  A:\n    columns: 5\n');
  });

  it('unlisted groups are written when their order was changed, up to the last one moved', () => {
    const cfg = both('layout:\n  A: # mine\n    columns: 4\n');
    cfg.groups = [...moveGroup(cfg.groups, cfg.groups[2].id, 1)];
    expect(patch(cfg, 'settings.yaml')).toEqual({ preserved: true, text: 'layout:\n  A: # mine\n    columns: 4\n  C:\n' });
  });

  const LIST = 'title: x\nlayout: # mine\n  - B:\n      style: row # wide\n      columns: 4\n      zone: 1\n  # second\n  - A:\n      tab: One\n';
  it('written as a list it is read like homepage does', () => {
    const cfg = both(LIST);
    expect(cfg.groups.map((g) => [g.name, g.style, g.tab])).toEqual([['B', 'row', ''], ['A', 'columns', 'One'], ['C', 'columns', '']]);
  });
  it('a change turns the list into a mapping and keeps comments and unknown keys', () => {
    const cfg = both(LIST);
    cfg.groups[0].columns = 5;
    expect(patch(cfg, 'settings.yaml')).toEqual({ preserved: true, text: LIST.replace('- B', '  B').replace('- A', '  A').replace('columns: 4', 'columns: 5') });
  });
  it('a change elsewhere leaves the list alone', () => {
    const cfg = both(LIST);
    cfg.settings.title = 'y';
    expect(patch(cfg, 'settings.yaml').text).toBe(LIST.replace('title: x', 'title: y'));
  });
});
