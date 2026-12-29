import { readFileSync, readdirSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { applyImportBatch, applyImportFile, buildAll, emptyConfig, importedOverLive, keepLayout, workingText } from '../src';
import type { Config } from '../src';
import { t } from './helpers';

const batch = (cfg: Config, files: Record<string, string>) => applyImportBatch(cfg, Object.entries(files).map(([name, text]) => ({ name, text })), t).cfg;
const live = (files: Record<string, string>) => batch(emptyConfig(), files);
const over = (cfg: Config, files: Record<string, string>) => importedOverLive(cfg, batch(cfg, files), t);
/** What publishing writes, and what the forms say it should hold */
const written = (c: Config, name: string) => workingText(c, name, (buildAll(c) as Record<string, string>)[name]);
const built = (c: Config, name: string) => parse((buildAll(c) as Record<string, string>)[name]);

const LIVE = {
  'services.yaml': '# live\n- Old:\n    - a:\n        href: http://a\n',
  'settings.yaml': 'title: Live # mine\ntheme: dark\nlayout:\n  Old:\n    style: row\n    columns: 4\n',
};

describe('importing over the live files', () => {
  it('writes the demo files exactly as they are, comments included', () => {
    const dir = new URL('../../../examples/demo-config/', import.meta.url);
    const files = Object.fromEntries(readdirSync(dir).map((f) => [f, readFileSync(new URL(f, dir), 'utf8')]));
    const c = over(live({}), files);
    for (const [name, text] of Object.entries(files)) expect(written(c, name), name).toBe(text);
  });

  it('a settings.yaml keeps its comments and the settings it does not mention', () => {
    const c = over(live(LIVE), { 'settings.yaml': '# new\ntitle: New # here\ncolor: slate\n' });
    const text = written(c, 'settings.yaml');
    expect(text).toContain('# new\ntitle: New # here');
    expect(parse(text)).toEqual(built(c, 'settings.yaml'));
    expect(parse(text)).toMatchObject({ title: 'New', color: 'slate', theme: 'dark', layout: { Old: { style: 'row', columns: 4 } } });
  });

  it('services alone leave settings.yaml as it is, and a later change keeps the imported comments', () => {
    const source = '# mine\n- Old:\n    - b: # why\n        href: http://b\n';
    for (const next of [batch, (c: Config, f: Record<string, string>) => keepLayout(c, applyImportFile(c, 'x', f['services.yaml'], t, 'services.yaml').cfg)]) {
      const before = live(LIVE);
      const c = importedOverLive(before, next(before, { 'services.yaml': source }), t);
      expect(written(c, 'services.yaml')).toBe(source);
      expect(written(c, 'settings.yaml')).toBe(LIVE['settings.yaml']);
      (c.groups[0].items[0] as { href: string }).href = 'http://c';
      expect(written(c, 'services.yaml')).toBe(source.replace('http://b', 'http://c'));
    }
  });

  it('importing the live file again drops pending changes', () => {
    const first = over(live(LIVE), { 'services.yaml': '- X:\n    - y:\n        href: http://y\n' });
    const c = over(first, LIVE);
    expect(written(c, 'services.yaml')).toBe(LIVE['services.yaml']);
    expect(c.edited).toEqual({}); // nothing left to publish
  });

  it('an unreadable file changes nothing, one homepage cannot load is written anew', () => {
    const twice = '- G:\n    - a:\n        href: http://1\n        href: http://2\n';
    expect(written(over(live(LIVE), { 'services.yaml': twice }), 'services.yaml')).toBe(LIVE['services.yaml']);
    const c = over(live(LIVE), { 'services.yaml': '# gone\n- G:\n- H:\n    - a:\n        href: http://1\n' });
    expect(parse(written(c, 'services.yaml'))).toEqual(built(c, 'services.yaml'));
    expect(written(c, 'services.yaml')).not.toContain('# gone');
  });
});
