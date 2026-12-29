import { describe, expect, it } from 'vitest';
import { applyImportBatch, buildAll, emptyConfig } from '../src';
import { diffFlat, flatten, readFixtures, t } from './helpers';

type Msg = { level: string; text: string };

const load = () => {
  const entries = readFixtures();
  const { cfg, msgs } = applyImportBatch(emptyConfig() as never, entries, t as never) as { cfg: any; msgs: Msg[] };
  return { entries, cfg, msgs, built: buildAll(cfg) as Record<string, string> };
};

describe('round trip with the demo files', () => {
  const { entries, cfg, msgs, built } = load();
  const get = (name: string) => entries.find((e: { name: string }) => e.name === name)!.text;
  const diff = (name: string) => diffFlat(flatten(get(name)), flatten(built[name]));

  it('reads all YAML files without errors', () => {
    expect(msgs.filter((m) => m.level === 'err')).toEqual([]);
  });

  it.each(['services.yaml', 'widgets.yaml', 'docker.yaml'])('%s: inhaltlich verlustfrei', (name) => {
    const d = diff(name);
    expect(d.missing).toEqual([]);
    expect(d.changed).toEqual([]);
    expect(d.added).toEqual([]);
  });

  it('services.yaml: groups, entries and widgets complete', () => {
    const groups = cfg.groups.filter((g: any) => g.kind === 'service');
    expect(groups.map((g: any) => g.name)).toContain('🌐 Server & Dienste');
    const items = groups.flatMap((g: any) => g.items);
    expect(items.length).toBeGreaterThan(10);
    expect(items.flatMap((i: any) => i.widgets).length).toBeGreaterThan(8);
  });

  it('settings.yaml: only known, harmless deviations', () => {
    const d = diff('settings.yaml');
    expect(d.changed).toEqual([]);
    expect(d.added).toEqual([]);
    // 1) layout entry of a group that is commented out in services.yaml (homepage ignores it)
    // 2) switch with value false: equal to homepage's default, therefore not written
    expect(d.missing.sort()).toEqual([
      'layout.🏡 Garten.columns = 1',
      'layout.🏡 Garten.style = row',
      'quicklaunch.hideInternetSearch = false',
      'quicklaunch.hideVisitURL = false',
    ]);
    expect(msgs.some((m) => m.level === 'warn' && m.text.includes('import.warnLayout') && m.text.includes('🏡 Garten'))).toBe(true);
  });

  it('starts without defaults: no keys that are missing in the original file', () => {
    const keys = (text: string) => new Set([...flatten(text).keys()].map((k) => k.split('.')[0]));
    const added = [...keys(built['settings.yaml'])].filter((k) => !keys(get('settings.yaml')).has(k));
    expect(added).toEqual([]);
  });

  it('keeps the original text (raw) for the unchanged display', () => {
    for (const name of ['services.yaml', 'widgets.yaml', 'docker.yaml', 'settings.yaml']) expect(cfg.raw[name]).toBe(get(name));
  });

  it('is stable: reading the output again gives the same output', () => {
    const again = applyImportBatch(
      emptyConfig() as never,
      Object.entries(built).filter(([n]) => /\.ya?ml$/.test(n)).map(([name, text]) => ({ name, text })),
      t as never,
    ).cfg;
    const second = buildAll(again) as Record<string, string>;
    for (const name of ['services.yaml', 'widgets.yaml', 'docker.yaml', 'settings.yaml']) expect(second[name]).toBe(built[name]);
  });
});
