import { describe, expect, it } from 'vitest';
import { applyEditedText, applyImportBatch, buildAll, emptyConfig, workingText } from '@hpe/core';
import { adoptNewFiles, markWritten, pendingOf } from '../src/sync';

const t = (k: string) => k;
const live = [{ name: 'services.yaml', text: '- Media:\n    - Sonarr:\n        href: http://a\n' }];
const other = [{ name: 'services.yaml', text: '- Tools:\n    - Git:\n        href: http://g\n' }];

describe('pendingOf after an import', () => {
  const loaded = applyImportBatch(emptyConfig(), live, t).cfg;
  const imported = applyImportBatch(loaded, other, t).cfg;

  it('with the comparison state of the live files (server mode) the import is a change to publish', () => {
    const cfg = { ...imported, raw: loaded.raw, snap: loaded.snap };
    expect(pendingOf(cfg, buildAll(cfg)).map((p) => p.name)).toContain('services.yaml');
  });

  it('with its own comparison state (no server) the imported file is the starting point', () => {
    expect(pendingOf(imported, buildAll(imported)).map((p) => p.name)).not.toContain('services.yaml');
  });
});

describe('pendingOf after editing the text', () => {
  const loaded = applyImportBatch(emptyConfig(), [...live, { name: 'settings.yaml', text: 'title: x\n' }], t).cfg;
  const edit = (cfg: typeof loaded, text: string) => applyEditedText(cfg, 'services.yaml', text, t).cfg;
  const pending = (cfg: typeof loaded) => pendingOf(cfg, buildAll(cfg));

  it('a comment alone is a change to publish', () => {
    expect(pending(edit(loaded, live[0].text + '# x\n'))).toEqual([{ name: 'services.yaml', isNew: false, add: 1, del: 0, edited: true }]);
  });
  it('edited back to the live text nothing is left to publish', () => {
    expect(pending(edit(edit(loaded, live[0].text + '# x\n'), live[0].text))).toEqual([]);
  });
});

describe('markWritten', () => {
  type Cfg = ReturnType<typeof emptyConfig>;
  const loaded = applyImportBatch(emptyConfig(), [...live, { name: 'settings.yaml', text: 'title: x\n' }], t).cfg;
  const build = (cfg: Cfg) => buildAll(cfg) as Record<string, string>;
  const href = (cfg: Cfg, url: string): Cfg => ({ ...cfg, groups: cfg.groups.map((g) => ({ ...g, items: g.items.map((i) => ({ ...i, href: url })) })) as Cfg['groups'] });
  const text = (url: string) => live[0].text.replace('http://a', url);
  const wrote = (now: Cfg, was: Cfg, s: string) => markWritten(now, { cfg: was, files: build(was) }, { 'services.yaml': s });
  const pending = (cfg: Cfg) => pendingOf(cfg, build(cfg)).map((p) => p.name);

  it('nothing is left to publish, and the written text is the new basis', () => {
    const was = href(loaded, 'http://b');
    const cfg = wrote(was, was, text('http://b'));
    expect([pending(cfg), cfg.raw['services.yaml']]).toEqual([[], text('http://b')]);
  });
  it('what was changed after it stays a change against the written file', () => {
    const was = href(loaded, 'http://b');
    const cfg = wrote(href(was, 'http://c'), was, text('http://b'));
    expect(pending(cfg)).toEqual(['services.yaml']);
    expect(workingText(cfg, 'services.yaml', build(cfg)['services.yaml'])).toBe(text('http://c'));
  });
  it('a text edited after it stays, also one taken back to the old live text', () => {
    const was = applyEditedText(loaded, 'services.yaml', text('http://b'), t).cfg;
    for (const url of ['http://c', 'http://a']) {
      const cfg = wrote(applyEditedText(was, 'services.yaml', text(url), t).cfg, was, text('http://b'));
      expect([pending(cfg), workingText(cfg, 'services.yaml', build(cfg)['services.yaml'])], url).toEqual([['services.yaml'], text(url)]);
    }
    expect(pending(wrote(was, was, text('http://b')))).toEqual([]);
  });
});

describe('adoptNewFiles', () => {
  const files = [...live, { name: 'kubernetes.yaml', text: 'mode: cluster # own\n' }, { name: 'proxmox.yaml', text: 'pve:\n  url: https://a\n' }].map((f) => ({ ...f, hash: 'h-' + f.name }));
  const old = applyImportBatch(emptyConfig(), [...live, { name: 'settings.yaml', text: 'title: x\n' }], t).cfg; // as an older version saved it: without the two files
  old.settings.title = 'y';

  it('an old draft adopts kubernetes.yaml and proxmox.yaml from the live files', () => {
    const r = adoptNewFiles(old, { 'services.yaml': 'old', 'proxmox.yaml': 'old' }, files, t);
    expect([r.cfg.kubernetes.mode, r.cfg.proxmoxNodes[0].name]).toEqual(['cluster', 'pve']);
    expect(r.hashes).toEqual({ 'services.yaml': 'old', 'kubernetes.yaml': 'h-kubernetes.yaml', 'proxmox.yaml': 'h-proxmox.yaml' });
    expect(pendingOf(r.cfg, buildAll(r.cfg)).map((p) => p.name)).toEqual(['settings.yaml']);
  });
  it('values the draft already has are not replaced', () => {
    const mine = { ...old, kubernetes: { ...old.kubernetes, mode: 'default' } };
    const r = adoptNewFiles(mine, {}, files, t);
    expect(r.cfg.kubernetes.mode).toBe('default');
    expect(r.hashes).not.toHaveProperty('kubernetes.yaml');
  });
});
