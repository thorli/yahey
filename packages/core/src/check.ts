/** Looks for likely mistakes in a configuration. Reads the model only, no address is opened: what does not answer is passed to reachFindings. */
import { blockKeys } from './model';
import { CATALOG_BY_TYPE, isBadSwitch, isPlainSecret, isSecretKey, optionKind } from './catalog';
import type { Bookmark, Config, Pair, Service, Widget } from './types';

export type FindingCode = 'duplicate-group' | 'duplicate-bookmark-group' | 'duplicate-item' | 'unknown-server' | 'container-without-server' | 'unknown-node'
  | 'widget-without-type' | 'widget-fields' | 'bad-switch' | 'duplicate-option' | 'plain-secret' | 'no-href' | 'bad-address'
  | 'link-down' | 'link-status' | 'icon-missing';

/** groupId with itemId, infoId or settingsCat: where it can be fixed. `params` fill the text, never with a secret */
export interface Finding {
  code: FindingCode; level: 'warn' | 'info';
  groupId?: string; itemId?: string; infoId?: string; settingsCat?: string;
  params: Record<string, string>;
}

/** What a widget cannot do without: its address, and one of the credentials the docs list. The docs also show optional keys, without
    saying so; some widgets take a key or a user with a password. */
const OPTIONAL_LOGIN = ['customapi', 'glances'];
function missingFields(w: Widget): string[] {
  const listed = CATALOG_BY_TYPE[w.type]?.f.map(([k]) => k) ?? [];
  const have = [...w.fields, ...w.headers].map(([k]) => k);
  const secrets = OPTIONAL_LOGIN.includes(w.type) ? [] : listed.filter(isSecretKey);
  return [...(listed.includes('url') && !have.includes('url') ? ['url'] : []), ...(have.some(isSecretKey) ? [] : secrets)];
}

/** homepage takes the host of the address when a bookmark has no description. If there is none, it shows an error instead of the whole group */
export const breaksGroup = (b: Pick<Bookmark, 'href' | 'description'>): boolean => !b.description && !/\{\{.*\}\}|\$\{.*\}/.test(b.href) && !URL.canParse(b.href);

export function checkConfig(cfg: Config): Finding[] {
  const out: Finding[] = [];
  const secrets = (pairs: Pair[], where: Partial<Finding>, name: string) =>
    pairs.forEach(([key, value]) => { if (isPlainSecret(key, value)) out.push({ code: 'plain-secret', level: 'info', ...where, params: { name, key } }); });
  /* the same key twice is not valid YAML, publishing refuses the file. `a` next to `a.b` is the same key too */
  const options = (keys: string[], where: Partial<Finding>, params: Record<string, string>) =>
    new Set(keys.filter((k, i) => k && (keys.indexOf(k) < i || keys.includes(k.split('.')[0]) && k.includes('.')))).forEach((key) => out.push({ code: 'duplicate-option', level: 'warn', ...where, params: { ...params, key } }));
  const servers = cfg.dockerServers.map((d) => d.name);
  const nodes = cfg.proxmoxNodes.map((n) => n.name);

  const groupNames = { service: new Set<string>(), bookmark: new Set<string>() };
  for (const g of cfg.groups) {
    /* homepage looks service groups up by name only, whatever their level. Bookmark groups share one entry in the layout */
    if (groupNames[g.kind].has(g.name)) out.push({ code: g.kind === 'service' ? 'duplicate-group' : 'duplicate-bookmark-group', level: 'warn', groupId: g.id, params: { name: g.name } });
    groupNames[g.kind].add(g.name);
    /* homepage finds a service by its name only, a bookmark by name and address */
    const itemKeys = new Set<string>();
    for (const it of g.items) {
      const add = (code: FindingCode, level: Finding['level'], params: Record<string, string> = {}) =>
        out.push({ code, level, groupId: g.id, itemId: it.id, params: { name: it.name, group: g.name, ...params } });
      const itemKey = g.kind === 'bookmark' ? `${it.name}-${it.href}` : it.name;
      if (itemKeys.has(itemKey)) add('duplicate-item', 'warn');
      itemKeys.add(itemKey);
      if (g.kind === 'bookmark') { if (breaksGroup(it as Bookmark)) add('bad-address', 'warn'); else if (!it.href) add('no-href', 'info'); continue; }

      const s = it as Service;
      if (s.server && !servers.includes(s.server)) add('unknown-server', 'warn', { server: s.server });
      if (s.container && !s.server && servers.length) add('container-without-server', 'info');
      if (s.proxmoxNode && !nodes.includes(s.proxmoxNode)) add('unknown-node', 'warn', { node: s.proxmoxNode });
      if (![s.href, s.ping, s.siteMonitor, s.container, s.proxmoxNode, s.app].some(Boolean) && !s.widgets.length) add('no-href', 'info');
      for (const w of s.widgets) {
        if (!w.type) { if (w.fields.length) add('widget-without-type', 'warn'); }
        else {
          const missing = missingFields(w);
          if (missing.length) add('widget-fields', 'info', { type: w.type, fields: missing.join(', ') });
        }
        for (const [key, value] of w.fields) if (optionKind(w.type, key) === 'switch' && isBadSwitch(value)) add('bad-switch', 'warn', { key });
        const at = { groupId: g.id, itemId: it.id }, names = { name: it.name, group: g.name };
        options(['type', ...w.fields.map(([k]) => k), ...blockKeys(w)], at, names);
        options(w.headers.map(([k]) => k), at, names);
        secrets([...w.fields, ...w.headers], { groupId: g.id, itemId: it.id }, it.name);
      }
    }
  }

  cfg.infoWidgets.forEach((w) => {
    for (const [key, value] of w.fields) if (optionKind(w.type, key, true) === 'switch' && isBadSwitch(value)) out.push({ code: 'bad-switch', level: 'warn', infoId: w.id, params: { name: w.type, key } });
    options(w.fields.map(([k]) => k), { infoId: w.id }, { name: w.type });
    secrets(w.fields, { infoId: w.id }, w.type);
  });
  /* the key is the name of the provider, the value always a secret */
  options(cfg.providers.map(([k]) => k), { settingsCat: 'providers' }, { name: 'providers' });
  cfg.providers.forEach(([key, value]) => { if (isPlainSecret('key', value)) out.push({ code: 'plain-secret', level: 'info', settingsCat: 'providers', params: { name: 'providers', key } }); });
  cfg.proxmoxNodes.forEach((n) => secrets([['secret', n.secret]], { settingsCat: 'proxmox' }, n.name));
  cfg.dockerServers.forEach((d) => secrets(d.headers, { settingsCat: 'docker' }, d.name));
  return out;
}

/** An address the server can open: http(s), without placeholders, and not on the machine of the browser */
const isCheckable = (href: string) => /^https?:\/\//.test(href) && href.length <= 2048 && !href.includes('{{') && URL.canParse(href) && !/^(localhost|127\..*|\[::1\])$/i.test(new URL(href).hostname);

/** Addresses and icons of the dashboard to try, each once */
export function reachTargets(cfg: Config): { links: string[]; icons: string[] } {
  const all = cfg.groups.flatMap((g) => [g, ...g.items]);
  const once = (list: string[]) => [...new Set(list.map((v) => v.trim()).filter(Boolean))];
  return { links: once(cfg.groups.flatMap((g) => g.items.map((it) => it.href))).filter(isCheckable), icons: once(all.map((x) => x.icon)) };
}

/** `links`: address -> 'down' or the HTTP status, only those with a problem. `icons`: the ones that did not load */
export function reachFindings(cfg: Config, links: Record<string, number | 'down'>, icons: ReadonlySet<string>): Finding[] {
  const out: Finding[] = [];
  for (const g of cfg.groups) {
    const icon = (x: { name: string; icon: string }, itemId?: string) => {
      if (icons.has(x.icon.trim())) out.push({ code: 'icon-missing', level: 'warn', groupId: g.id, ...(itemId ? { itemId } : {}), params: { name: x.name, icon: x.icon.trim() } });
    };
    icon(g);
    for (const it of g.items) {
      const url = it.href.trim(); const problem = Object.hasOwn(links, url) ? links[url] : null;
      if (problem !== null) out.push({ code: problem === 'down' ? 'link-down' : 'link-status', level: 'warn', groupId: g.id, itemId: it.id, params: { name: it.name, url, status: String(problem) } });
      icon(it, it.id);
    }
  }
  return out;
}
