import { describe, expect, it } from 'vitest';
import { isYamlName } from '@hpe/core';
import { applyImportBatch, buildAll, emptyConfig, newService, patchIds } from '@hpe/core';
import type { Config } from '@hpe/core';
import { canShowResult, fileDiff, publishedText, resolveView } from '../src/yamlview';

const facts = (o: Partial<{ hasRaw: boolean; hasSnap: boolean; untouched: boolean; yaml: boolean }> = {}) =>
  ({ hasRaw: true, hasSnap: true, untouched: false, yaml: true, ...o });

describe('resolveView', () => {
  it('auto: unchanged shows the original', () => {
    expect(resolveView('auto', facts({ untouched: true }))).toBe('raw');
  });
  it('auto: after a change it shows the result of the publication', () => {
    expect(resolveView('auto', facts())).toBe('result');
  });
  it('auto without an original shows the generator output', () => {
    expect(resolveView('auto', facts({ hasRaw: false }))).toBe('gen');
  });
  it('auto for CSS and JS (not YAML) shows original or generator, never a result', () => {
    expect(resolveView('auto', facts({ yaml: false }))).toBe('gen');
    expect(resolveView('auto', facts({ yaml: false, untouched: true }))).toBe('raw');
  });
  it('auto without a baseline falls back to the generator', () => {
    expect(resolveView('auto', facts({ hasSnap: false }))).toBe('gen');
  });
  it('an explicit choice applies as long as it is possible', () => {
    expect(resolveView('raw', facts())).toBe('raw');
    expect(resolveView('gen', facts())).toBe('gen');
    expect(resolveView('result', facts())).toBe('result');
  });
  it('a choice that is not possible falls back', () => {
    expect(resolveView('raw', facts({ hasRaw: false }))).toBe('gen');
    expect(resolveView('result', facts({ hasRaw: false }))).toBe('gen');
    expect(resolveView('result', facts({ yaml: false }))).toBe('gen');
  });
  it('without debug mode (allowGen=false) "gen" is only shown if there is no other view', () => {
    expect(resolveView('gen', facts(), false)).toBe('result');
    expect(resolveView('gen', facts({ untouched: true }), false)).toBe('raw');
    expect(resolveView('gen', facts({ hasRaw: false }), false)).toBe('gen');
    expect(resolveView('gen', facts({ yaml: false }), false)).toBe('gen'); // CSS/JS without a result: nothing else to show
    expect(resolveView('gen', facts({ yaml: false, untouched: true }), false)).toBe('raw');
    expect(resolveView('gen', facts(), true)).toBe('gen');
  });
  it('canShowResult needs YAML, original and baseline', () => {
    expect(canShowResult(facts())).toBe(true);
    expect(canShowResult(facts({ hasSnap: false }))).toBe(false);
    expect(canShowResult(facts({ hasRaw: false }))).toBe(false);
    expect(canShowResult(facts({ yaml: false }))).toBe(false);
  });
  it('isYamlName recognizes yaml and yml', () => {
    expect(isYamlName('services.yaml')).toBe(true);
    expect(isYamlName('x.yml')).toBe(true);
    expect(isYamlName('custom.css')).toBe(false);
    expect(isYamlName('notyaml')).toBe(false);
  });
});

describe('publishedText', () => {
  const raw = '# Kopf\n- Gruppe:\n    - Eintrag:\n        href: http://a # Hinweis\n';
  it('changes only the changed place and keeps comments', () => {
    const snap = '---\n- Gruppe:\n    - Eintrag:\n        href: http://a\n';
    const gen = '---\n- Gruppe:\n    - Eintrag:\n        href: http://b\n';
    const r = publishedText(raw, snap, gen);
    expect(r.preserved).toBe(true);
    expect(r.text).toBe('# Kopf\n- Gruppe:\n    - Eintrag:\n        href: http://b # Hinweis\n');
  });
  it('without a change the original file comes back unchanged', () => {
    const snap = '---\n- Gruppe:\n    - Eintrag:\n        href: http://a\n';
    expect(publishedText(raw, snap, snap)).toEqual({ text: raw, preserved: true });
  });
  it('broken original file: generated text, preserved is false', () => {
    const r = publishedText('a: [unclosed\n', '---\n- x: 1\n', '---\n- x: 2\n');
    expect(r.preserved).toBe(false);
    expect(r.text).toBe('---\n- x: 2\n');
  });
});

describe('fileDiff', () => {
  const raw = '# Kopf\n- Gruppe:\n    - Eintrag:\n        href: http://a # Hinweis\n';
  const snap = '---\n- Gruppe:\n    - Eintrag:\n        href: http://a\n';
  it('without original text there is no comparison', () => {
    expect(fileDiff('services.yaml', undefined, snap, snap)).toBeNull();
    expect(fileDiff('services.yaml', '', snap, snap)).toBeNull();
  });
  it('unchanged: nothing changed, comments do not count', () => {
    const d = fileDiff('services.yaml', raw, snap, snap)!;
    expect(d.changed).toBe(false);
    expect(d.exact).toBe(true);
    expect(d.published).toEqual({ text: raw, preserved: true });
    expect(d.added + d.removed).toBe(0);
  });
  it('YAML with baseline: exactly the change to the original file, with a counter', () => {
    const gen = snap.replace('http://a', 'http://b');
    const d = fileDiff('services.yaml', raw, snap, gen)!;
    expect(d.exact).toBe(true);
    expect(d.changed).toBe(true);
    expect([d.added, d.removed]).toEqual([1, 1]);
    expect(d.published!.text).toContain('href: http://b # Hinweis');
  });
  it('a new entry next to a deleted one: the ids from the import keep them apart, an older draft has none', () => {
    const cfg = applyImportBatch(emptyConfig(), [{ name: 'services.yaml', text: raw + '        app: x\n' }], (k) => k).cfg;
    const next = { ...cfg, groups: [{ ...cfg.groups[0], items: [{ ...newService('Neu'), href: 'http://n' }] }] } as Config;
    const f = 'services.yaml';
    const d = fileDiff(f, next.raw[f], next.snap[f], buildAll(next)[f], patchIds(next, f))!;
    expect(d.published!.text).toContain('- Neu:');
    expect(d.published!.text).not.toContain('app: x');
    expect(patchIds({ ...next, snapIds: {} }, f)).toBeUndefined();
  });
  it('YAML without baseline: normalized comparison, not exact', () => {
    const d = fileDiff('services.yaml', raw, undefined, snap.replace('http://a', 'http://b'))!;
    expect(d.exact).toBe(false);
    expect(d.published).toBeNull();
    expect(d.changed).toBe(true);
  });
  it('CSS is compared as text', () => {
    const d = fileDiff('custom.css', 'a { }\n', 'a { }\n', 'a { }\nb { }\n')!;
    expect(d.exact).toBe(false);
    expect([d.added, d.removed, d.changed]).toEqual([1, 0, true]);
  });
});
