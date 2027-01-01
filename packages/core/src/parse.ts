// Reading existing homepage files into the editor's model.
// YAML is read into data with the yaml library (normalize.ts: readYaml) and then transferred into the model.
// Comments and spelling stay in the original text (cfg.raw), the model only knows the values.
import { stringify } from 'yaml';
import { emptyConfig, childGroups, layoutChildren, newWidget, newService, newBookmark, newGroup, newDockerServer, newProxmoxNode, emptyKubernetes, structureWidget, uid } from './model';
import { buildAll, entryIds } from './build';
import { optionInfo } from './catalog';
import { listItem } from './option-list';
import { YAML_OUT, isEmptyYaml, readYaml } from './normalize';
import type { Bookmark, BookmarkGroup, Config, DockerServer, Group, GroupKind, InfoWidget, Kubernetes, Pair, ProxmoxNode, Service, ServiceGroup, Widget } from './types';

/** Translator for the messages (keys with placeholders) */
export type Translate = (key: string, vars?: Record<string, unknown>) => string;

export interface ImportMsg { level: 'ok' | 'warn' | 'err' | 'skip'; text: string }
export interface ImportResult { cfg: Config; msgs: ImportMsg[] }

/* ---------------------- Values from the data that was read ---------------------- */

type Entries = Array<[string, unknown]>;

/** Key-value pairs of a mapping in file order, nothing else */
const entriesOf = (v: unknown): Entries => (v instanceof Map ? [...v].map(([k, x]): [string, unknown] => [String(k), x]) : []);

/** Entry of a list that consists of exactly one key ("- Name: ..."), or a mapping with several */
const listEntries = (v: unknown): Entries => (Array.isArray(v) ? v.flatMap(entriesOf) : []);

/** Empty lists and mappings count as a value ("[]", "{}"), everything else nested does not */
const isNested = (v: unknown): boolean => (Array.isArray(v) ? v.length > 0 : v instanceof Map ? v.size > 0 : false);

/** Text of a single value: numbers and booleans as text, empty list "[]", empty mapping "{}".
    null (key without a value) and nested values have no text. */
function scalar(v: unknown): string | undefined {
  if (v === null || v === undefined || isNested(v)) return undefined;
  if (Array.isArray(v)) return '[]';
  if (v instanceof Map) return '{}';
  return String(v);
}

/** "true" and "false" written as text keep their quotes: homepage takes the text "false" for on in some options */
const withQuotes = (v: unknown, text: string): string => (typeof v === 'string' && /^(true|false)$/.test(v) ? `"${v}"` : text);

/** Nested value (or key without value) as YAML text, as the widget carries it along as a block */
const blockText = (key: string, value: unknown): string => stringify(new Map([[key, value]]), YAML_OUT).replace(/\s+$/, '');

/** A simple list under "fields" becomes the field "fields" again with comma-separated values. The generator
    writes it as a flow list (fields: ["a", "b"]), as homepage shows it in the docs. */
function fieldsFromList(v: unknown): string | null {
  if (!Array.isArray(v) || !v.length) return null;
  const items: string[] = [];
  for (const x of v) {
    const s = scalar(x);
    if (s === undefined || s === '' || /[,[\]{}]/.test(s)) return null;
    items.push(s);
  }
  return items.join(', ');
}

/** A list of simple values as one value in square brackets, null if it holds anything else */
const flowList = (v: unknown): string | null =>
  Array.isArray(v) && v.every((x) => x !== null && x !== undefined && !(x instanceof Map) && !Array.isArray(x)) ? `[${v.map((x) => listItem(String(x), typeof x === 'string')).join(', ')}]` : null;

/* ---------------------- services.yaml and bookmarks.yaml ---------------------- */

const SERVICE_KEYS: Record<string, keyof Service> = {
  id: 'elementId', icon: 'icon', href: 'href', description: 'description', ping: 'ping', siteMonitor: 'siteMonitor',
  server: 'server', container: 'container', target: 'target', statusStyle: 'statusStyle',
  proxmoxNode: 'proxmoxNode', proxmoxVMID: 'proxmoxVMID', proxmoxType: 'proxmoxType',
  namespace: 'namespace', app: 'app', podSelector: 'podSelector',
};
const BOOKMARK_KEYS: Record<string, keyof Bookmark> = { id: 'elementId', abbr: 'abbr', href: 'href', icon: 'icon', description: 'description' };

/** A widget from its keys. Simple values become fields, headers own lines; everything nested
    (mappings, requestBody, highlight …) stays as text in the block and is split up afterwards by structureWidget. */
function readWidget(node: unknown): Widget {
  const w = newWidget();
  const blocks: string[] = [];
  const type = scalar(node instanceof Map ? node.get('type') : undefined) ?? '';
  for (const [key, val] of entriesOf(node)) {
    const text = scalar(val);
    if (key === 'type' && text !== undefined) { w.type = text === 'TYPE' ? '' : text; continue; } // the placeholder of build.ts for a missing type
    if (key === 'headers' && val instanceof Map) {
      for (const [hk, hv] of entriesOf(val)) { const s = scalar(hv); if (s !== undefined) w.headers.push([hk, s]); }
      continue;
    }
    if (key === 'mappings' && text === '[]') continue; // as a field it would stand next to the first mapping added in the form
    if (text !== undefined) { w.fields.push([key, key === 'fields' ? text.replace(/[[\]"']/g, '').trim() : withQuotes(val, text)]); continue; }
    const list = key === 'fields' ? fieldsFromList(val) : optionInfo(type, key)?.k === 'multi' ? flowList(val) : null;
    if (list !== null) w.fields.push([key, list]);
    else blocks.push(blockText(key, val));
  }
  w.block = blocks.join('\n');
  return structureWidget(w);
}

function readService(name: string, node: unknown): Service {
  const item = newService(name);
  item.widgets = [];
  for (const [key, val] of entriesOf(node)) {
    if (key === 'widget' || key === 'widgets') {
      /* "widget" is a single widget, "widgets" a list. Without content an empty widget remains. */
      const nodes = Array.isArray(val) ? val.filter((x) => x instanceof Map) : [val];
      for (const n of nodes) item.widgets.push(readWidget(n));
      if (key === 'widgets') item.widgetsList = true;
      continue;
    }
    const text = scalar(val);
    if (text === undefined) continue;
    const field = SERVICE_KEYS[key];
    if (field) (item as unknown as Record<string, string>)[field] = text;
    else if (key === 'showStats') item.showStats = text === 'true' ? true : text === 'false' ? false : null;
  }
  return item;
}

function readBookmark(name: string, node: unknown): Bookmark {
  const item = newBookmark(name);
  /* Bookmarks are a list of single values ("- href: ..."), a mapping is read the same way */
  for (const [key, val] of Array.isArray(node) ? listEntries(node) : entriesOf(node)) {
    const text = scalar(val);
    const field = BOOKMARK_KEYS[key];
    if (field && text !== undefined && text !== '') item[field] = text;
  }
  return item;
}

function readGroups(data: unknown, kind: 'service', errMsg: string): ServiceGroup[];
function readGroups(data: unknown, kind: 'bookmark', errMsg: string): BookmarkGroup[];
function readGroups(data: unknown, kind: GroupKind, errMsg: string): Group[] {
  const groups: Group[] = [];
  const readGroup = (groupName: string, groupNode: unknown, parent?: string): void => {
    const g = newGroup(groupName, kind);
    g.items = [];
    groups.push(g);
    if (g.kind === 'service' && parent) g.parent = parent;
    for (const [itemName, itemNode] of listEntries(groupNode)) {
      /* as in homepage, a list under a service name is a nested group */
      if (g.kind === 'service' && Array.isArray(itemNode)) readGroup(itemName, itemNode, g.id);
      else if (g.kind === 'service') g.items.push(readService(itemName, itemNode));
      else g.items.push(readBookmark(itemName, itemNode));
    }
  };
  for (const [groupName, groupNode] of listEntries(data)) readGroup(groupName, groupNode);
  if (!groups.length) throw new Error(errMsg);
  return groups;
}

/** Names of nested groups in the file that the model does not have: a draft from before the editor could read them. Deleting the group deletes them too. */
export function hiddenGroups(cfg: Config, g: Group): string[] {
  const file = 'services.yaml';
  const source = cfg.edited?.[file] ?? cfg.raw?.[file];
  if (g.kind !== 'service' || g.parent || !source) return [];
  const groupsIn = (text: string) => listEntries(readYaml(text).data).map(([name, items]) => ({ name, inside: listEntries(items).filter(([, v]) => Array.isArray(v)).map(([n]) => n) }));
  try {
    const known = groupsIn(cfg.snap[file]);
    const at = (cfg.snapIds?.[file] ?? []).findIndex((row) => row[0] === g.id);
    const old = at < 0 ? known.find((x) => x.name === g.name) : known[at]; // under its name in the file, the group may be renamed since
    return groupsIn(source).filter((x) => x.name === old?.name).flatMap((x) => x.inside).filter((n) => !old?.inside.includes(n));
  } catch { return []; } // unreadable file: nothing was read from it either
}

/* ---------------------- Simple trees for settings.yaml and docker.yaml ---------------------- */

/** Mapping (order is kept), text or list of texts */
type Simple = string | string[] | Map<string, Simple>;

function toSimple(v: unknown): Simple {
  if (v instanceof Map) return new Map(entriesOf(v).map(([k, x]): [string, Simple] => [k, toSimple(x)]));
  if (Array.isArray(v)) return v.map((x) => scalar(x)).filter((x): x is string => x !== undefined);
  /* A key without a value counts as an empty mapping (like a section without entries) */
  return v === null || v === undefined ? new Map() : scalar(v) ?? '';
}

const text = (v: Simple | undefined): string | undefined => (typeof v === 'string' ? v : undefined);
const group = (v: Simple | undefined): Map<string, Simple> | undefined => (v instanceof Map ? v : undefined);
const isTrue = (v: Simple | undefined): boolean => v === 'true';

function readSimple(data: unknown): Map<string, Simple> {
  return group(toSimple(data)) ?? new Map();
}

/* ---------------------- widgets.yaml ---------------------- */

/** Options of an info widget: nested options become dotted keys (format.timeStyle),
    simple lists become one value in square brackets. */
function readInfoFields(opts: unknown): Pair[] {
  const fields: Pair[] = [];
  const walk = (node: unknown, prefix: string | null) => {
    for (const [key, val] of entriesOf(node)) {
      const full = prefix ? `${prefix}.${key}` : key;
      if (val instanceof Map && val.size) { walk(val, full); continue; }
      if (Array.isArray(val) && val.length) {
        fields.push([full, flowList(val) ?? `[${val.map((x) => (typeof x === 'string' && /[,[\]{}"]/.test(x) ? JSON.stringify(x) : scalar(x)) ?? JSON.stringify(x instanceof Map ? Object.fromEntries(x) : x)).join(', ')}]`]);
        continue;
      }
      const s = scalar(val);
      if (s !== undefined) fields.push([full, withQuotes(val, s)]);
    }
  };
  walk(opts, null);
  return fields;
}

function readInfoWidgets(data: unknown): InfoWidget[] {
  const out = listEntries(data).map(([type, opts]): InfoWidget => ({ id: uid(), type, fields: readInfoFields(opts) }));
  if (!out.length) throw new Error('empty');
  return out;
}

/* ---------------------- settings.yaml ---------------------- */

/** Apply settings.yaml to the configuration, including the layout block. */
function applySettings(cfg: Config, data: unknown, t: Translate): ImportResult {
  const list = data instanceof Map ? data.get('layout') : null;
  /* homepage also takes the layout as a list of groups, of each item only the first key */
  const root = readSimple(Array.isArray(list) ? new Map([...data as Map<unknown, unknown>, ['layout', new Map(list.flatMap((x) => (x instanceof Map ? [...x].slice(0, 1) : [])))]]) : data);
  if (!root.size) throw new Error('empty');
  const msgs: ImportMsg[] = [];
  const s = { ...cfg.settings };
  const settings = s as unknown as Record<string, string | number | boolean>;
  const get = (k: string) => root.get(k);
  for (const k of ['title', 'description', 'startUrl', 'favicon', 'theme', 'color', 'headerStyle', 'iconStyle',
    'language', 'base', 'instanceName', 'cardBlur', 'target', 'statusStyle', 'bookmarksStyle', 'cardStyle', 'blockStyle', 'font']) {
    const v = text(get(k));
    if (v !== undefined) settings[k] = v;
  }
  for (const k of ['fullWidth', 'useEqualHeights', 'disableCollapse', 'groupsInitiallyCollapsed', 'showStats',
    'hideVersion', 'disableUpdateCheck', 'hideErrors', 'disableIndexing']) {
    if (root.has(k)) settings[k] = isTrue(get(k));
  }
  for (const k of ['maxGroupColumns', 'maxBookmarkGroupColumns']) {
    const v = text(get(k));
    if (v !== undefined && !isNaN(Number(v))) settings[k] = Number(v);
  }
  /* without a value of its own homepage takes the one of the service groups, which counts from 7 for bookmarks */
  if (!root.has('maxBookmarkGroupColumns') && Number(settings.maxGroupColumns) > 6) settings.maxBookmarkGroupColumns = settings.maxGroupColumns;

  let background = { ...cfg.background };
  const bg = get('background');
  if (typeof bg === 'string') background = { image: bg, blur: '', saturate: '', brightness: '', opacity: '' };
  else if (bg instanceof Map) {
    const o = (k: string) => text(bg.get(k)) ?? '';
    background = { image: o('image'), blur: o('blur'), saturate: o('saturate'), brightness: o('brightness'), opacity: o('opacity') };
  }

  let quicklaunch = { ...cfg.quicklaunch };
  const qk = group(get('quicklaunch'));
  if (qk) {
    quicklaunch = {
      enabled: true,
      provider: text(qk.get('provider')) ?? '',
      url: text(qk.get('url')) ?? '', target: text(qk.get('target')) ?? '', suggestionUrl: text(qk.get('suggestionUrl')) ?? '',
      searchDescriptions: isTrue(qk.get('searchDescriptions')), hideInternetSearch: isTrue(qk.get('hideInternetSearch')),
      showSearchSuggestions: text(qk.get('showSearchSuggestions')) ?? '', hideVisitURL: isTrue(qk.get('hideVisitURL')),
      mobileButtonPosition: text(qk.get('mobileButtonPosition')) ?? '',
    };
  }

  let providers = cfg.providers;
  const pv = group(get('providers'));
  if (pv) {
    providers = []; const nested: string[] = [];
    for (const [k, v] of pv) { if (typeof v === 'string') providers.push([k, v]); else nested.push(k); }
    if (nested.length) msgs.push({ level: 'warn', text: t('import.warnProviders', { names: nested.join(', ') }) });
  }

  let groups = cfg.groups;
  const layout = group(get('layout'));
  if (layout) {
    const byId = new Map(cfg.groups.map((g) => [g.id, g]));
    const ordered: Group[] = []; const unmatched: string[] = [];
    /* a services and a bookmarks group of the same name share one entry, both get its options */
    const apply = (gs: Group[], o: Map<string, Simple>): Group[] => {
      const columns = text(o.get('columns'));
      const given = (k: string) => !!text(o.get(k)); // emptied counts as not set
      const patched = gs.map((g): Group => ({
        ...g,
        style: o.get('style') === 'row' ? 'row' : 'columns',
        columns: columns && !isNaN(Number(columns)) ? Number(columns) : g.columns,
        icon: text(o.get('icon')) ?? g.icon,
        header: !o.has('header') || o.get('header') !== 'false',
        tab: g.parent ? '' : text(o.get('tab')) ?? '', // homepage reads it at the top level only
        initiallyCollapsed: given('initiallyCollapsed') ? isTrue(o.get('initiallyCollapsed')) : null,
        iconsOnly: isTrue(o.get('iconsOnly')),
        useEqualHeights: given('useEqualHeights') ? isTrue(o.get('useEqualHeights')) : null,
      }));
      patched.forEach((g) => byId.set(g.id, g));
      /* options of nested groups are mappings under the name of the group */
      const inside = layoutChildren(cfg.groups, gs[0]);
      for (const [name, opts] of o) {
        if (!(opts instanceof Map)) continue;
        const child = inside.filter((x) => x.name === name);
        if (child.length) apply(child, opts); else unmatched.push(name);
      }
      return patched;
    };
    for (const [name, opts] of layout) {
      const gs = childGroups(cfg.groups).filter((x) => x.name === name);
      if (gs.length) ordered.push(...apply(gs, group(opts) ?? new Map())); else unmatched.push(name);
    }
    const rest = cfg.groups.filter((g) => !ordered.some((o) => o.id === g.id)).map((g) => byId.get(g.id) as Group);
    groups = [...ordered, ...rest];
    if (unmatched.length) msgs.push({ level: 'warn', text: t('import.warnLayout', { names: unmatched.join(', ') }) });
  }

  return { cfg: { ...cfg, settings: s, background, quicklaunch, providers, groups }, msgs };
}

/* ---------------------- docker.yaml ---------------------- */

/** Unknown keys are reported because homepage silently ignores them, see src/utils/config/docker.js. */
const DOCKER_KEYS = ['socket', 'host', 'port', 'protocol', 'tls', 'headers', 'swarm'];

function readDocker(data: unknown): { servers: DockerServer[]; unknown: string[] } {
  const servers: DockerServer[] = []; const unknown: string[] = [];
  for (const [name, v] of readSimple(data)) {
    if (!(v instanceof Map)) continue;
    for (const k of v.keys()) if (!DOCKER_KEYS.includes(k)) unknown.push(`${name}.${k}`);
    const d = newDockerServer(name);
    const socket = text(v.get('socket'));
    if (socket) { d.mode = 'socket'; d.socket = socket; }
    else {
      d.mode = 'host'; d.socket = '';
      d.host = text(v.get('host')) ?? '';
      d.port = text(v.get('port')) ?? ''; d.protocol = text(v.get('protocol')) ?? '';
      const tls = group(v.get('tls'));
      if (tls) { d.tlsCa = text(tls.get('caFile')) ?? ''; d.tlsCert = text(tls.get('certFile')) ?? ''; d.tlsKey = text(tls.get('keyFile')) ?? ''; }
      const headers = group(v.get('headers'));
      if (headers) d.headers = [...headers].filter((e): e is Pair => typeof e[1] === 'string');
    }
    d.swarm = isTrue(v.get('swarm'));
    servers.push(d);
  }
  return { servers, unknown };
}

/* ---------------------- kubernetes.yaml and proxmox.yaml ---------------------- */

function readKubernetes(data: unknown): Kubernetes {
  const root = readSimple(data);
  const flag = (k: string) => { const v = text(root.get(k)); return v === 'true' ? true : v === 'false' ? false : v || null; };
  return { mode: text(root.get('mode')) ?? '', ingress: flag('ingress'), traefik: flag('traefik'), gateway: flag('gateway') };
}

/** Entries that are not a mapping are left out, publishing does not touch them */
function readProxmox(data: unknown): ProxmoxNode[] {
  return [...readSimple(data)].flatMap(([name, v]) => (v instanceof Map
    ? [{ ...newProxmoxNode(name), url: text(v.get('url')) ?? '', token: text(v.get('token')) ?? '', secret: text(v.get('secret')) ?? '' }] : []));
}

/* ---------------------- Recognising files ---------------------- */

export const IMPORT_FILES = ['services.yaml', 'bookmarks.yaml', 'widgets.yaml', 'docker.yaml', 'kubernetes.yaml', 'proxmox.yaml', 'custom.css', 'custom.js', 'settings.yaml'];

/** Content detection in case the file name tells nothing. */
function sniffFileKind(source: string): string | null {
  const s = String(source || '');
  if (/^\s*(layout|quicklaunch|providers|headerStyle|cardBlur|bookmarksStyle|cardStyle|blockStyle|maxGroupColumns)\s*:/m.test(s)) return 'settings.yaml';
  if (/^\s*-\s+(resources|search|openmeteo|openweathermap|datetime|greeting|glances|logo|stocks|kubernetes|longhorn|unifi_controller)\s*:\s*$/m.test(s)) return 'widgets.yaml';
  if (/^\s*socket\s*:\s*\/.*docker\.sock/m.test(s)) return 'docker.yaml';
  if (/^\s*-?\s*abbr\s*:/m.test(s)) return 'bookmarks.yaml';
  if (/^\s*(widget|widgets|siteMonitor|ping|container|server)\s*:/m.test(s)) return 'services.yaml';
  if (/href\s*:/.test(s) && /^\s*-\s+.+:\s*$/m.test(s)) return 'bookmarks.yaml';
  return null;
}

/** Determine the file type from name or content. Names may deviate,
    e.g. bookmarks.yml, bookmarks (1).yaml, my-bookmarks.yaml.bak */
export function detectFileKind(fileName: string, source: string): string | null {
  const base = String(fileName).split(/[\\/]/).pop()!.toLowerCase()
    .replace(/\s*\(\d+\)/g, '')
    .replace(/\.(bak|old|orig|sample|example|txt)$/g, '');
  if (/\.css$/.test(base)) return 'custom.css';
  if (/\.js$/.test(base)) return 'custom.js';
  if (base.includes('bookmark')) return 'bookmarks.yaml';
  if (base.includes('service')) return 'services.yaml';
  if (base.includes('widget')) return 'widgets.yaml';
  if (base.includes('setting')) return 'settings.yaml';
  if (base.includes('kubernetes')) return 'kubernetes.yaml';
  if (base.includes('proxmox')) return 'proxmox.yaml';
  if (base.includes('docker') && !base.includes('compose')) return 'docker.yaml';
  return sniffFileKind(source);
}

/** Make browser errors readable, e.g. NotReadableError on missing permission. */
export function errText(err: unknown): string {
  if (!err) return '?';
  if (typeof err === 'string') return err;
  const e = err as { name?: string; message?: string };
  const name = e.name || 'Error';
  const msg = e.message || '';
  return msg && msg !== name ? `${name}: ${msg}` : name;
}

/** true if nothing except comments, blank lines and document markers is in it */
function hasYamlContent(source: string): boolean {
  return String(source || '').split(/\r?\n/).some((l) => {
    const x = l.trim();
    return x && !x.startsWith('#') && x !== '---' && x !== '...';
  });
}

/* ---------------------- Import ---------------------- */

/** Apply a file to the configuration. Returns the new configuration and messages.
    forced fixes the type, otherwise it is detected from name and content. */
export function applyImportFile(cfg: Config, fileName: string, source: string, t: Translate, forced?: string): ImportResult {
  const shown = String(fileName).split(/[\\/]/).pop() as string;
  const kind = forced && forced !== 'auto' ? forced : detectFileKind(fileName, source);
  if (!kind) return { cfg, msgs: [{ level: 'skip', text: t('import.skipped', { file: shown }) }] };
  const readMsg: ImportMsg = { level: 'ok', text: t('import.readAs', { file: shown, as: kind }) };
  const withRaw = (c: Config): Config => {
    const next = { ...c, raw: { ...(cfg.raw || {}), [kind]: source } };
    if (cfg.edited) { next.edited = { ...cfg.edited }; delete next.edited[kind]; }
    return { ...next, snap: { ...(cfg.snap || {}), [kind]: (buildAll(next) as Record<string, string>)[kind] }, snapIds: { ...cfg.snapIds, [kind]: entryIds(next)[kind] } };
  };

  /* Empty or fully commented-out YAML file: valid, but without entries.
     The original text is preserved and goes into the output. */
  if (kind !== 'custom.css' && kind !== 'custom.js' && (!hasYamlContent(source) || (kind !== 'docker.yaml' && isEmptyYaml(source)))) {
    let next = cfg;
    if (kind === 'services.yaml') next = { ...cfg, groups: cfg.groups.filter((g) => g.kind !== 'service') };
    else if (kind === 'bookmarks.yaml') next = { ...cfg, groups: cfg.groups.filter((g) => g.kind !== 'bookmark') };
    else if (kind === 'widgets.yaml') next = { ...cfg, infoWidgets: [] };
    else if (kind === 'docker.yaml') next = { ...cfg, dockerServers: [] };
    else if (kind === 'kubernetes.yaml') next = { ...cfg, kubernetes: emptyKubernetes() };
    else if (kind === 'proxmox.yaml') next = { ...cfg, proxmoxNodes: [] };
    return { cfg: withRaw(next), msgs: [readMsg, { level: 'warn', text: t('import.emptyFile', { file: shown }) }] };
  }

  try {
    let next = cfg; const msgs: ImportMsg[] = [];
    if (kind === 'custom.css') next = { ...cfg, customCss: source };
    else if (kind === 'custom.js') next = { ...cfg, customJs: source };
    else {
      const { data, joined } = readYaml(source);
      if (joined.length) msgs.push({ level: 'warn', text: t('import.multilineJoined', { names: [...new Set(joined)].join(', ') }) });
      if (kind === 'services.yaml') next = { ...cfg, groups: [...cfg.groups.filter((g) => g.kind !== 'service'), ...readGroups(data, 'service', t('import.noGroups'))] };
      else if (kind === 'bookmarks.yaml') next = { ...cfg, groups: [...cfg.groups.filter((g) => g.kind !== 'bookmark'), ...readGroups(data, 'bookmark', t('import.noGroups'))] };
      else if (kind === 'widgets.yaml') next = { ...cfg, infoWidgets: readInfoWidgets(data) };
      else if (kind === 'docker.yaml') {
        const r = readDocker(data);
        next = { ...cfg, dockerServers: r.servers };
        if (r.unknown.length) msgs.push({ level: 'warn', text: t('import.dockerUnknown', { keys: r.unknown.join(', ') }) });
      } else if (kind === 'kubernetes.yaml') next = { ...cfg, kubernetes: readKubernetes(data) };
      else if (kind === 'proxmox.yaml') next = { ...cfg, proxmoxNodes: readProxmox(data) };
      else if (kind === 'settings.yaml') {
        const r = applySettings(cfg, data, t);
        next = r.cfg; msgs.push(...r.msgs);
      }
    }
    return { cfg: withRaw(next), msgs: [readMsg, ...msgs] };
  } catch (e) {
    return { cfg: withRaw(cfg), msgs: [{ level: 'err', text: t('import.parseError', { file: shown, reason: (e as Error).message || '?' }) }] };
  }
}

/** Groups imported without a settings.yaml get the layout back that the groups of the same name had in `before`. */
export function keepLayout(before: Config, after: Config): Config {
  if (after.groups === before.groups) return after;
  const old = (buildAll({ ...emptyConfig(), groups: before.groups }) as Record<string, string>)['settings.yaml'];
  const groups = applySettings({ ...emptyConfig(), groups: after.groups }, readYaml(old).data, (key) => key).cfg.groups;
  return { ...after, groups };
}

/** Apply several files, settings.yaml last so that the layout block takes effect. */
export function applyImportBatch(cfg: Config, entries: Array<{ name: string; text: string }>, t: Translate): ImportResult {
  const rank = (e: { name: string; text: string }) => {
    const k = detectFileKind(e.name, e.text);
    const i = k ? IMPORT_FILES.indexOf(k) : -1;
    return i === -1 ? 99 : i;
  };
  const shown = (e: { name: string }) => e.name.split(/[\\/]/).pop() as string;
  const kindOf = (e: { name: string; text: string }) => detectFileKind(e.name, e.text);
  const real = new Set(entries.map(shown).filter((n) => IMPORT_FILES.includes(n)));
  /* services_old.yaml next to services.yaml: the copy must not win */
  const copies = entries.filter((e) => shown(e) !== kindOf(e) && real.has(kindOf(e) ?? ''));
  const sorted = entries.filter((e) => !copies.includes(e)).sort((a, b) => rank(a) - rank(b));
  let cur = cfg; const msgs: ImportMsg[] = copies.map((e) => ({ level: 'skip', text: t('import.copy', { file: shown(e), as: kindOf(e) }) }));
  let settings = false;
  sorted.forEach((e) => { const r = applyImportFile(cur, e.name, e.text, t); cur = r.cfg; msgs.push(...r.msgs); settings ||= kindOf(e) === 'settings.yaml' && r.msgs.every((m) => m.level !== 'err'); });
  if (cfg.groups.length && !settings) cur = keepLayout(cfg, cur);
  /* Refresh snapshots at the end, settings.yaml can change the other files. */
  const built = buildAll(cur) as Record<string, string>;
  const snap: Record<string, string> = {};
  Object.keys(cur.raw || {}).forEach((k) => { snap[k] = built[k]; });
  return { cfg: { ...cur, snap, snapIds: entryIds(cur) }, msgs };
}
