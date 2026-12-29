import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CATALOG_BY_TYPE, CONFIG_FILES, applyImportBatch, buildAll, emptyConfig } from '../src';
import { diffFlat, flatten, t } from './helpers';

// The demo set in examples/demo-config is used for the README screenshots.
// It must cover every file the editor handles and survive a round trip unchanged.
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../examples/demo-config');
const read = (name: string) => fs.readFileSync(path.join(dir, name), 'utf8');
const entries = CONFIG_FILES.map((name) => ({ name, text: read(name) }));
const { cfg, msgs } = applyImportBatch(emptyConfig() as never, entries as never, t as never) as { cfg: any; msgs: Array<{ level: string; text: string }> };
const built = buildAll(cfg) as Record<string, string>;
const services = cfg.groups.filter((g: any) => g.kind === 'service').flatMap((g: any) => g.items);
const widgets = services.flatMap((s: any) => s.widgets);

describe('demo config (examples/demo-config)', () => {
  it('has exactly the files the editor handles', () => {
    expect(fs.readdirSync(dir).sort()).toEqual([...CONFIG_FILES].sort());
  });

  it('imports without errors or warnings', () => {
    expect(msgs.filter((m) => m.level !== 'ok')).toEqual([]);
  });

  it.each(['services.yaml', 'bookmarks.yaml', 'widgets.yaml', 'settings.yaml', 'docker.yaml', 'kubernetes.yaml', 'proxmox.yaml'])('%s survives a round trip', (name) => {
    expect(diffFlat(flatten(read(name)), flatten(built[name]))).toEqual({ missing: [], added: [], changed: [] });
  });

  it('custom.css and custom.js are taken over unchanged', () => {
    expect(built['custom.css']).toBe(read('custom.css'));
    expect(built['custom.js']).toBe(read('custom.js'));
  });

  it('uses only widget types and fields values from the catalog', () => {
    for (const w of widgets) {
      const entry = CATALOG_BY_TYPE[w.type];
      expect(entry, w.type).toBeTruthy();
      const fields = w.fields.find(([k]: [string, string]) => k === 'fields');
      if (fields) for (const f of fields[1].replace(/[\[\]"]/g, '').split(',').map((x: string) => x.trim())) expect(entry.a, `${w.type}: ${f}`).toContain(f);
    }
  });

  it('references only Docker servers and tabs that exist', () => {
    const servers = cfg.dockerServers.map((d: any) => d.name);
    for (const s of services) if (s.server) expect(servers, s.name).toContain(s.server);
    expect([...new Set(cfg.groups.map((g: any) => g.tab))]).toEqual(['Apps', 'Infrastructure', 'Links']);
  });

  it('shows the features the screenshots need', () => {
    expect(services.some((s: any) => s.widgets.length > 1)).toBe(true);
    expect(services.some((s: any) => s.ping) && services.some((s: any) => s.siteMonitor)).toBe(true);
    expect(services.some((s: any) => s.proxmoxVMID)).toBe(true);
    expect(widgets.some((w: any) => w.highlight.length)).toBe(true);
    expect(widgets.some((w: any) => w.mappings.some((m: any) => m.remap.length && !m.raw))).toBe(true);
    expect(widgets.some((w: any) => w.mappings.some((m: any) => m.additionalField))).toBe(true);
    expect(widgets.some((w: any) => w.mappingsMode === 'dynamic')).toBe(true);
    expect(widgets.some((w: any) => w.headers.length)).toBe(true);
    expect(cfg.groups.some((g: any) => g.kind === 'bookmark' && g.iconsOnly)).toBe(true);
    expect(cfg.infoWidgets.find((w: any) => w.type === 'openmeteo').fields).toEqual(expect.arrayContaining([['latitude', '48.2085'], ['longitude', '16.3731']]));
  });

  it('contains no real secrets or private addresses', () => {
    for (const { name, text } of entries) {
      expect(text, name).not.toMatch(/\b(10|172\.(1[6-9]|2\d|3[01])|192\.168)\.\d+\.\d+/);
      for (const m of text.matchAll(/^\s*(?:key|password|token|secret|apiKey)\s*:\s*(.+)$/gim)) expect(m[1], name).toMatch(/\{\{HOMEPAGE_VAR_\w+\}\}/);
    }
  });
});
