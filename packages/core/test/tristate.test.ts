import { describe, expect, it } from 'vitest';
import { applyImportFile, buildAll, emptyConfig, startsCollapsed } from '../src';
import type { Config, ServiceGroup } from '../src';
import { t } from './helpers';

const load = (files: Record<string, string>) => Object.entries(files).reduce<Config>((cfg, [name, text]) => applyImportFile(cfg, name, text, t).cfg, emptyConfig());

describe('values that fall back to a global setting', () => {
  it('a group without initiallyCollapsed stays unset, true and false are kept', () => {
    const cfg = load({
      'services.yaml': '- A:\n    - S:\n        href: x\n- B:\n    - S:\n        href: x\n- C:\n    - S:\n        href: x\n',
      'settings.yaml': 'groupsInitiallyCollapsed: true\nlayout:\n  A:\n    initiallyCollapsed: false\n  B:\n    initiallyCollapsed: true\n  C:\n    style: row\n    columns: 2\n',
    });
    expect(cfg.groups.map((g) => g.initiallyCollapsed)).toEqual([false, true, null]);
    const out = buildAll(cfg)['settings.yaml'];
    expect(out).toContain('initiallyCollapsed: false');
    expect(out.match(/ initiallyCollapsed/g)).toHaveLength(2); // the two groups that set it; the third stays unset
  });

  it('the group wins over the global setting, an unset group follows it', () => {
    const s = { groupsInitiallyCollapsed: true };
    expect(startsCollapsed({ initiallyCollapsed: false }, s)).toBe(false);
    expect(startsCollapsed({ initiallyCollapsed: null }, s)).toBe(true);
    expect(startsCollapsed({ initiallyCollapsed: true }, { groupsInitiallyCollapsed: false })).toBe(true);
    expect(startsCollapsed({ initiallyCollapsed: null }, { groupsInitiallyCollapsed: false })).toBe(false);
  });

  it('showStats on a service is unset, true or false', () => {
    const cfg = load({ 'services.yaml': '- G:\n    - A:\n        href: x\n    - B:\n        href: x\n        showStats: true\n    - C:\n        href: x\n        showStats: false\n' });
    const items = (cfg.groups[0] as ServiceGroup).items;
    expect(items.map((i) => i.showStats)).toEqual([null, true, false]);
    const out = buildAll(cfg)['services.yaml'];
    expect(out.match(/showStats/g)).toHaveLength(2);
    expect(out).toContain('showStats: false');
  });
});

describe('settings added in homepage 2.6', () => {
  it('cardStyle, blockStyle and font are read and written', () => {
    const cfg = load({ 'settings.yaml': 'cardStyle: hairline\nblockStyle: refined\nfont: plexData\n' });
    expect(cfg.settings).toMatchObject({ cardStyle: 'hairline', blockStyle: 'refined', font: 'plexData' });
    const out = buildAll(cfg)['settings.yaml'];
    expect(out).toContain('cardStyle: hairline');
    expect(out).toContain('blockStyle: refined');
    expect(out).toContain('font: plexData');
    const none = buildAll(emptyConfig())['settings.yaml'];
    expect(none).not.toMatch(/cardStyle|blockStyle|font:/);
  });

  it('quicklaunch.target belongs to a custom provider', () => {
    const text = 'quicklaunch:\n  provider: custom\n  url: https://www.ecosia.org/search?q=\n  target: _self\n  suggestionUrl: https://ac.ecosia.org/autocomplete?type=list&q=\n';
    const cfg = load({ 'settings.yaml': text });
    expect(cfg.quicklaunch.target).toBe('_self');
    expect(buildAll(cfg)['settings.yaml']).toContain('  target: _self');
    const google = { ...cfg, quicklaunch: { ...cfg.quicklaunch, provider: 'google' } };
    expect(buildAll(google)['settings.yaml']).not.toContain('target: _self');
  });

  it('quicklaunch.showSearchSuggestions is unset, true or false; false from an old draft means unset', () => {
    const out = (line: string) => buildAll(load({ 'settings.yaml': `quicklaunch:\n  provider: google\n${line}` }))['settings.yaml'];
    expect(out('')).not.toContain('showSearchSuggestions');
    expect(out('  showSearchSuggestions: true\n')).toContain('  showSearchSuggestions: true\n');
    expect(out('  showSearchSuggestions: false\n')).toContain('  showSearchSuggestions: false\n');
    const cfg = load({ 'settings.yaml': 'quicklaunch:\n  provider: google\n' });
    const draft = (old: boolean) => buildAll({ ...cfg, quicklaunch: { ...cfg.quicklaunch, showSearchSuggestions: old as unknown as string } })['settings.yaml'];
    expect(draft(false)).not.toContain('showSearchSuggestions');
    expect(draft(true)).toContain('  showSearchSuggestions: true\n');
  });
});
