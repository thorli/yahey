import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CONFIG_FILES, applyImportBatch, checkConfig, emptyConfig, reachFindings, reachTargets } from '../src';
import { t } from './helpers';

const check = (services: string, more: Record<string, string> = {}) =>
  checkConfig(applyImportBatch(emptyConfig(), Object.entries({ 'services.yaml': services, ...more }).map(([name, text]) => ({ name, text })), t).cfg);
/** One service "S" in the group "G" */
const service = (lines: string, more?: Record<string, string>) => check(`- G:\n    - S:\n${lines.split('\n').map((l) => '        ' + l).join('\n')}\n`, more);
const codes = (f: ReturnType<typeof check>) => f.map((x) => x.code);

describe('checkConfig', () => {
  it('finds nothing in an empty configuration', () => expect(checkConfig(emptyConfig())).toEqual([]));

  it('duplicate-group: also on another level', () => {
    const two = '- A:\n    - S:\n        href: http://s\n    - B:\n        - T:\n            href: http://t\n';
    expect(check(two)).toEqual([]);
    const [f, ...rest] = check(`${two}- B:\n    - U:\n        href: http://u\n`);
    expect([f.code, f.level, f.params, !!f.groupId, rest]).toEqual(['duplicate-group', 'warn', { name: 'B' }, true, []]);
  });

  it('duplicate-bookmark-group: a services group of the same name is fine', () => {
    const group = '- A:\n    - S:\n        - href: http://s\n';
    const services = '- A:\n    - S:\n        href: http://s\n';
    expect(check(services, { 'bookmarks.yaml': group })).toEqual([]);
    expect(check(services, { 'bookmarks.yaml': group + group })).toMatchObject([{ code: 'duplicate-bookmark-group', level: 'warn', params: { name: 'A' } }]);
  });

  it('duplicate-item: only within a group', () => {
    const one = '- A:\n    - S:\n        href: http://s\n';
    expect(check(`${one}- B:\n    - S:\n        href: http://s\n`)).toEqual([]);
    expect(check(`${one}    - S:\n        href: http://s\n`)).toMatchObject([{ code: 'duplicate-item', params: { name: 'S', group: 'A' } }]);
  });

  it('duplicate-item: bookmarks only with the same address', () => {
    const bookmarks = (href: string) => ({ 'bookmarks.yaml': `- A:\n    - S:\n        - href: http://s\n    - S:\n        - href: ${href}\n` });
    expect(check('', bookmarks('http://t'))).toEqual([]);
    expect(check('', bookmarks('http://s'))).toMatchObject([{ code: 'duplicate-item', params: { name: 'S', group: 'A' } }]);
  });

  it('unknown-server and container-without-server', () => {
    const docker = { 'docker.yaml': 'local:\n  socket: /var/run/docker.sock\n' };
    expect(service('server: local\ncontainer: s', docker)).toEqual([]);
    expect(codes(service('server: other\ncontainer: s', docker))).toEqual(['unknown-server']);
    expect(service('container: s', docker)).toMatchObject([{ code: 'container-without-server', level: 'info' }]);
    expect(service('container: s')).toEqual([]);
  });

  it('unknown-node', () => {
    const node = { 'proxmox.yaml': 'pve:\n  url: https://a\n' };
    expect(service('proxmoxNode: pve\nproxmoxVMID: 1', node)).toEqual([]);
    expect(service('proxmoxNode: pvx\nproxmoxVMID: 1', node)).toMatchObject([{ code: 'unknown-node', params: { node: 'pvx' } }]);
  });

  it('widget-without-type and widget-fields', () => {
    expect(codes(service('widget:\n  url: http://a'))).toEqual(['widget-without-type']);
    expect(service('widget:\n  type: sonarr\n  url: http://a')).toMatchObject([{ code: 'widget-fields', level: 'info', params: { fields: 'key', type: 'sonarr' } }]);
    expect(service('widget:\n  type: sonarr\n  url: http://a\n  key: "{{HOMEPAGE_VAR_S}}"')).toEqual([]);
  });

  it('plain-secret: names the key and never the value', () => {
    const found = [
      ...service('widget:\n  type: customapi\n  url: http://a\n  headers:\n    X-Api-Key: geheim1'),
      ...service('widget:\n  type: sonarr\n  url: http://a\n  key: geheim2'),
      ...check('[]', { 'settings.yaml': 'providers:\n  openweathermap: geheim3\n', 'proxmox.yaml': 'pve:\n  secret: geheim4\n', 'widgets.yaml': '- openweathermap:\n    apiKey: geheim5\n' }),
    ];
    expect(codes(found)).toEqual(Array(5).fill('plain-secret'));
    expect(found.map((f) => f.params.key)).toEqual(['X-Api-Key', 'key', 'apiKey', 'openweathermap', 'secret']);
    expect(found.slice(2).map((f) => f.settingsCat ?? !!f.infoId)).toEqual([true, 'providers', 'proxmox']);
    expect(JSON.stringify(found)).not.toContain('geheim');
  });

  it('no-href: not for a service that shows something else', () => {
    expect(codes(service('description: x'))).toEqual(['no-href']);
    for (const l of ['href: http://a', 'ping: a', 'siteMonitor: http://a', 'container: a', 'app: a']) expect(service(l), l).toEqual([]);
    expect(codes(check('[]', { 'bookmarks.yaml': '- L:\n    - B:\n        - abbr: B\n' }))).toEqual(['bad-address']);
    expect(codes(check('[]', { 'bookmarks.yaml': '- L:\n    - B:\n        - description: x\n' }))).toEqual(['no-href']);
  });

  it('has nothing to say about the demo dashboard', () => {
    const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../examples/demo-config');
    const cfg = applyImportBatch(emptyConfig(), CONFIG_FILES.map((name) => ({ name, text: fs.readFileSync(path.join(dir, name), 'utf8') })), t).cfg;
    expect(checkConfig(cfg)).toEqual([]);
  });
});

describe('links and icons', () => {
  const cfg = applyImportBatch(emptyConfig(), [{ name: 'services.yaml', text: ['- G:', '    - Dead:', '        href: http://dead', '        icon: nope.png', '    - Gone:', '        href: http://gone/x',
    '    - Same:', '        href: http://dead', '    - Var:', '        href: "{{HOMEPAGE_VAR_X}}"', '    - VarHost:', '        href: "http://{{HOMEPAGE_VAR_X}}/"', '    - Mine:', '        href: http://localhost:3000', '    - Path:', '        href: /x', ''].join('\n') }], t).cfg;

  it('tries each address once, without placeholders, paths and the machine of the browser', () =>
    expect(reachTargets(cfg)).toEqual({ links: ['http://dead', 'http://gone/x'], icons: ['nope.png'] }));

  it('names every entry with a problem, and none after the address was changed', () => {
    const found = (c: typeof cfg) => reachFindings(c, { 'http://dead': 'down', 'http://gone/x': 404 }, new Set(['nope.png'])).map((f) => [f.code, f.params.name]);
    expect(found(cfg)).toEqual([['link-down', 'Dead'], ['icon-missing', 'Dead'], ['link-status', 'Gone'], ['link-down', 'Same']]);
    const fixed = structuredClone(cfg); fixed.groups[0].items.forEach((it) => { it.href = 'http://ok'; it.icon = ''; });
    expect(found(fixed)).toEqual([]);
  });
});
