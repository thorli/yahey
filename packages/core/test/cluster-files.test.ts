import { describe, expect, it } from 'vitest';
import { applyImportFile, buildAll, emptyConfig, isEmptyYaml, newProxmoxNode, patchIds, patchYaml } from '../src';
import type { Config } from '../src';
import { t } from './helpers';

/** Read a file, change the model, return the text that would be published */
const change = (name: string, text: string, fn: (c: Config) => void) => {
  const read = applyImportFile(emptyConfig(), name, text, t).cfg;
  const cfg = structuredClone(read); fn(cfg);
  const gen = (buildAll(cfg) as Record<string, string>)[name];
  return { read, text: patchYaml(text, read.snap[name], gen, patchIds(cfg, name)).text };
};
const service = (c: Config) => c.groups[0].items[0] as any;

describe('Kubernetes fields of a service', () => {
  const file = '- Media:\n    - Emby:\n        href: http://e # home\n        namespace: media\n        app: emby\n        podSelector: ""\n        weight: 3\n';

  it('are read, an empty podSelector counts as set', () => {
    const s = service(change('services.yaml', file, () => {}).read);
    expect([s.namespace, s.app, s.podSelector]).toEqual(['media', 'emby', '']);
  });
  it('change only their own line', () => {
    expect(change('services.yaml', file, (c) => { service(c).app = 'emby2'; }).text).toBe(file.replace('app: emby', 'app: emby2'));
    expect(change('services.yaml', file, (c) => { service(c).podSelector = null; }).text).toBe(file.replace('        podSelector: ""\n', ''));
  });
  it('are not written when they are not set', () => {
    const plain = '- Media:\n    - Emby:\n        href: http://e\n';
    const cfg = change('services.yaml', plain, () => {}).read;
    expect(service(cfg).podSelector).toBeNull();
    expect(buildAll(cfg)['services.yaml']).not.toMatch(/podSelector|namespace|app:/);
  });
});

describe('kubernetes.yaml', () => {
  const file = '# cluster\nmode: default # later: cluster\ntraefik: true\nextra: 1\n';

  it('keeps comments and unknown keys when the mode changes', () => {
    const r = change('kubernetes.yaml', file, (c) => { c.kubernetes.mode = 'cluster'; c.kubernetes.gateway = false; });
    expect(r.read.kubernetes).toEqual({ mode: 'default', ingress: null, traefik: true, gateway: null });
    expect(r.text).toBe('# cluster\nmode: cluster # later: cluster\ntraefik: true\ngateway: false\nextra: 1\n');
  });
  it('shows a placeholder as it is and keeps it', () => {
    const r = change('kubernetes.yaml', 'mode: default\ntraefik: "{{HOMEPAGE_VAR_T}}"\n', (c) => { c.kubernetes.mode = 'cluster'; });
    expect(r.read.kubernetes.traefik).toBe('{{HOMEPAGE_VAR_T}}');
    expect(r.text).toBe('mode: cluster\ntraefik: "{{HOMEPAGE_VAR_T}}"\n');
    expect(buildAll(r.read)['kubernetes.yaml']).toContain('traefik: "{{HOMEPAGE_VAR_T}}"');
  });
  it('an empty file empties the model, an empty model gives an empty file', () => {
    const filled = applyImportFile(emptyConfig(), 'kubernetes.yaml', file, t).cfg;
    expect(applyImportFile(filled, 'kubernetes.yaml', '# nothing\n', t).cfg.kubernetes).toEqual(emptyConfig().kubernetes);
    expect(isEmptyYaml(buildAll(emptyConfig())['kubernetes.yaml'])).toBe(true);
  });
});

describe('proxmox.yaml', () => {
  const file = 'old: text\npve: # main\n  url: https://a:8006\n  token: "u@pam!x"\n  secret: s1\n  extra: 1\nlab:\n  url: https://b:8006\n';

  it('reads the nodes, renames one and deletes one, the rest stays', () => {
    const r = change('proxmox.yaml', file, (c) => { c.proxmoxNodes[0].name = 'pve1'; });
    expect(r.read.proxmoxNodes.map((n) => [n.name, n.url, n.token, n.secret])).toEqual([['pve', 'https://a:8006', 'u@pam!x', 's1'], ['lab', 'https://b:8006', '', '']]);
    expect(r.text).toBe(file.replace('pve:', 'pve1:'));
    expect(change('proxmox.yaml', file, (c) => { c.proxmoxNodes[0].name = 'pve1'; c.proxmoxNodes.pop(); }).text).toBe(file.replace('pve:', 'pve1:').slice(0, -'lab:\n  url: https://b:8006\n'.length));
  });
  it('adds a node to a file that only has comments', () => {
    const r = change('proxmox.yaml', '---\n# pve:\n#   url: x\n', (c) => { c.proxmoxNodes.push({ ...newProxmoxNode('pve'), url: 'https://a:8006' }); });
    expect(r.text).toContain('# pve:\n');
    expect(applyImportFile(emptyConfig(), 'proxmox.yaml', r.text, t).cfg.proxmoxNodes).toMatchObject([{ name: 'pve', url: 'https://a:8006' }]);
  });
  it('an empty model gives an empty file', () => expect(isEmptyYaml(buildAll(emptyConfig())['proxmox.yaml'])).toBe(true));
});
