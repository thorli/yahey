import { isCollection, parseDocument } from 'yaml';
import { childGroups, isLayoutOption, layoutChildren, widgetBlockLines } from './model';
import { isSecretKey } from './catalog';
import type { BookmarkGroup, Config, Group, Pair, ServiceGroup, Widget } from './types';

function buildDockerYaml(cfg: Config): string {
  const L: string[] = ["---", "# docker.yaml", "# https://gethomepage.dev/configs/docker/", ""];
  const servers = (cfg.dockerServers || []).filter((d) => d.name);
  if (!servers.length) return L.concat("{}").join("\n");
  servers.forEach((d) => {
    L.push(`${qKey(d.name)}:`);
    if (d.mode === "socket") {
      L.push(`  socket: ${q(d.socket || "/var/run/docker.sock")}`);
    } else {
      L.push(`  host: ${q(d.host)}`);
      if (d.port) L.push(`  port: ${q(d.port)}`);
      if (d.protocol) L.push(`  protocol: ${q(d.protocol)}`);
      if (d.tlsCa || d.tlsCert || d.tlsKey) {
        L.push("  tls:");
        if (d.tlsCa) L.push(`    caFile: ${q(d.tlsCa)}`);
        if (d.tlsCert) L.push(`    certFile: ${q(d.tlsCert)}`);
        if (d.tlsKey) L.push(`    keyFile: ${q(d.tlsKey)}`);
      }
      const h = (d.headers || []).filter(([k]) => k);
      if (h.length) {
        L.push("  headers:");
        h.forEach(([k, v]) => L.push(`    ${qKey(k)}: ${q(v)}`));
      }
    }
    if (d.swarm) L.push("  swarm: true");
    L.push("");
  });
  return L.join("\n");
}

function buildKubernetesYaml(cfg: Config): string {
  const L: string[] = ["---", "# kubernetes.yaml", "# https://gethomepage.dev/configs/kubernetes/", ""];
  const { mode, ...flags } = cfg.kubernetes;
  const rows = Object.entries(flags).filter(([, v]) => v !== null).map(([k, v]) => `${k}: ${q(v)}`);
  if (mode) rows.unshift(`mode: ${q(mode)}`);
  return L.concat(rows.length ? rows : "{}").join("\n");
}

function buildProxmoxYaml(cfg: Config): string {
  const L: string[] = ["---", "# proxmox.yaml", "# https://gethomepage.dev/configs/proxmox/", ""];
  const nodes = cfg.proxmoxNodes.filter((n) => n.name);
  if (!nodes.length) return L.concat("{}").join("\n");
  nodes.forEach((n) => {
    L.push(`${qKey(n.name)}:`, `  url: ${q(n.url, true)}`);
    if (n.token) L.push(`  token: ${q(n.token, true)}`);
    if (n.secret) L.push(`  secret: ${q(n.secret, true)}`);
    L.push("");
  });
  return L.join("\n");
}

/* Generate all target files from the configuration. */
export function buildAll(cfg: Config) {
  return {
    "services.yaml": buildServicesYaml(cfg),
    "bookmarks.yaml": buildBookmarksYaml(cfg),
    "widgets.yaml": buildWidgetsYaml(cfg),
    "settings.yaml": buildSettingsYaml(cfg),
    "docker.yaml": buildDockerYaml(cfg),
    "kubernetes.yaml": buildKubernetesYaml(cfg),
    "proxmox.yaml": buildProxmoxYaml(cfg),
    "custom.css": cfg.customCss,
    "custom.js": cfg.customJs,
  };
}

/** Ids of the entries in the order buildAll writes them: one row per top-level group (group, its items, its nested groups) or info widget.
    The publish step uses them to tell a renamed or moved entry from a deleted and a new one. */
export function entryIds(cfg: Config): Record<string, string[][]> {
  const row = (g: Group): string[] => [g.id, ...g.items.map((i) => i.id), ...childGroups(cfg.groups, g.id).flatMap(row)];
  const rows = (kind: Group['kind']) => childGroups(cfg.groups).filter((g) => g.kind === kind).map(row);
  const layoutRow = (g: Group): string[] => [g.id, ...layoutGroups(cfg, g).flatMap(layoutRow)];
  return {
    "services.yaml": rows("service"), "bookmarks.yaml": rows("bookmark"), "widgets.yaml": cfg.infoWidgets.map((w) => [w.id]),
    "settings.yaml": layoutGroups(cfg).map(layoutRow),
  };
}

/** Groups of one level with an entry in the layout. A services and a bookmarks group of the same name share one, twice would be a duplicate key */
const layoutGroups = (cfg: Config, parent?: Group): Group[] =>
  (parent ? layoutChildren(cfg.groups, parent).filter((g) => !isLayoutOption(g.name)) : childGroups(cfg.groups))
    .filter((g, i, all) => all.findIndex((x) => x.name === g.name) === i);

/* ---------------------- YAML ---------------------- */

/** A value in YAML spelling. `text` is for free text (name, description, URL): there `[WIP]` or `{x}` is text.
    Elsewhere a bracketed value stays a list or mapping, as widget options need it, but only if YAML can read it as one. */
export function q(v: unknown, text = false): string {
  const s = String(v);
  if (s === "") return '""';
  if (hasOddChar(s) || TIMESTAMP.test(s)) return quoted(s);
  if (/^\{\{.*\}\}$/.test(s.trim())) return quoted(s); // homepage placeholder {{HOMEPAGE_VAR_X}}, not a YAML flow map
  if (!text && /^(\[.*\]|\{.*\})$/.test(s.trim())) {
    const d = parseDocument(s.trim());
    if (!d.errors.length && isCollection(d.contents)) return s.trim();
  }
  if (/^(true|false)$/.test(s) || (!text && /^"(true|false)"$/.test(s))) return s; // with quotes it is text in the file, see withQuotes in parse.ts
  /* a number stays bare only if YAML reads back the same text: 0123, 1.10, 1e3 or 0x1F would change */
  if (KEY_NUMBER.test(s) || (s.trim() !== "" && !isNaN(Number(s)))) return String(Number(s)) === s ? s : quoted(s);
  if (/^[-?:,\[\]{}#&*!|>'"%@`]/.test(s)) return quoted(s);
  if (/:\s|:$|\s#|^\s|\s$/.test(s)) return quoted(s);
  if (KEY_RESERVED.test(s)) return quoted(s);
  return s;
}
/* Keys (group, item and widget names): quoted only if YAML would read them differently otherwise.
   Special characters such as ! or umlauts and emojis need no quotes. */
const KEY_RESERVED = /^(null|true|false|yes|no|on|off|~|<<)$/i; // << would merge its value into the parent
/** homepage reads these as a date, not as the text that was typed */
const TIMESTAMP = /^\d{4}-\d{1,2}-\d{1,2}([Tt\s]|$)/;
/** In quotation marks. JSON leaves some characters as they are that YAML does not allow or treats as a line end */
const quoted = (s: string): string => JSON.stringify(s).replace(/[\x7f-\x9f\u2028\u2029\ufeff\ufffe\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
const KEY_NUMBER = /^[-+]?(\.\d+|\d+(\.\d*)?)([eE][-+]?\d+)?$|^0x[0-9a-f]+$|^0o[0-7]+$|^[-+]?\.(inf|nan)$/i;
/* Control characters (also 0x7f-0x9f), line separators U+2028/2029, the byte order mark U+FEFF, non-characters and halves of a pair */
function hasOddChar(s: string): boolean {
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0;
    if (c < 32 || (c >= 127 && c <= 159) || c === 8232 || c === 8233 || c === 65279 || c === 65534 || c === 65535 || (c >= 0xd800 && c <= 0xdfff)) return true;
  }
  return false;
}
/** An icon has to be text: homepage calls startsWith() on it and fails on a number */
const qIcon = (v: string): string => (/^(true|false)$/.test(v) || KEY_NUMBER.test(v) ? quoted(v) : q(v, true));
export function qKey(k: unknown): string {
  const s = String(k);
  const plain = s !== "" && s === s.trim()
    && !hasOddChar(s) // control characters, line separators, byte order mark
    && !/^[-?:](\s|$)/.test(s) && !/^[,\[\]{}#&*!|>'"%@`]/.test(s) // punctuation with its own meaning at the start
    && !/^(-{3}|\.{3})/.test(s) // document markers
    && !/:(\s|$)|\s#/.test(s) // ": " and " #" in the text
    && !KEY_RESERVED.test(s) && !KEY_NUMBER.test(s) && !TIMESTAMP.test(s); // would be read as null, boolean, number or date
  return plain ? s : quoted(s);
}
const pad = (n: number) => " ".repeat(n);

function emitFields(fields: Pair[] | undefined, indent: number, L: string[]): void {
  const maps: Record<string, Pair[]> = Object.create(null); // the names come from the user, `constructor` is one too
  const order: Array<['leaf', string, string] | ['map', string]> = [];
  (fields || []).forEach(([k, v]) => {
    if (!k) return;
    const i = k.indexOf(".");
    if (i === -1) order.push(["leaf", k, v]);
    else { const p = k.slice(0, i), rest = k.slice(i + 1); if (!maps[p]) { maps[p] = []; order.push(["map", p]); } maps[p].push([rest, v]); }
  });
  order.forEach((e) => {
    if (e[0] === "leaf") {
      if (e[1] === "fields" && !/^\[/.test(String(e[2]).trim())) {
        const arr = String(e[2]).split(",").map((x) => x.trim()).filter(Boolean);
        L.push(`${pad(indent)}fields: [${arr.map((x) => quoted(x)).join(", ")}]`);
      } else L.push(`${pad(indent)}${qKey(e[1])}: ${q(e[2], isSecretKey(e[1]))}`); // {abc} as a password is text
    } else {
      L.push(`${pad(indent)}${qKey(e[1])}:`);
      emitFields(maps[e[1]], indent + 2, L); // every further dot is one more level
    }
  });
}

/* Output a widget. indent is the level of the keys, listItem sets the
   dash in front of the type line, as needed in a widgets list. */
function emitWidget(w: Widget, indent: number, listItem: boolean, L: string[]): void {
  L.push(`${pad(indent)}${listItem ? "- " : ""}type: ${q(w.type || "TYPE")}`);
  const inner = listItem ? indent + 2 : indent;
  emitFields(w.fields, inner, L);
  const headers = (w.headers || []).filter(([k]) => k);
  if (headers.length) {
    L.push(`${pad(inner)}headers:`);
    headers.forEach(([k, v]) => L.push(`${pad(inner + 2)}${qKey(k)}: ${q(v, true)}`));
  }
  widgetBlockLines(w).forEach((l) => L.push(l.trim() ? pad(inner) + l : ""));
}

function buildServicesYaml(cfg: Config): string {
  const L: string[] = ["---", "# services.yaml", "# https://gethomepage.dev/configs/services/", ""];
  const groupsIn = (parent?: string) => childGroups(cfg.groups, parent).filter((g): g is ServiceGroup => g.kind === "service");
  /* services first, then the nested groups: homepage shows them in this order, whatever the file says */
  const emitGroup = (g: ServiceGroup, indent: number) => {
    const inside = groupsIn(g.id);
    L.push(`${pad(indent)}- ${qKey(g.name)}:`);
    if (!g.items.length && !inside.length) L.push(`${pad(indent + 4)}[]`);
    g.items.forEach((s) => {
      L.push(`${pad(indent + 4)}- ${qKey(s.name)}:`);
      const p = (k: string, v: unknown) => L.push(`${pad(indent + 8)}${k}: ${q(v, true)}`);
      if (s.elementId) p("id", s.elementId);
      if (s.icon) L.push(`${pad(indent + 8)}icon: ${qIcon(s.icon)}`);
      if (s.href) p("href", s.href);
      if (s.description) p("description", s.description);
      if (s.ping) p("ping", s.ping);
      if (s.siteMonitor) p("siteMonitor", s.siteMonitor);
      if (s.server) p("server", s.server);
      if (s.container) p("container", s.container);
      if (s.proxmoxNode) p("proxmoxNode", s.proxmoxNode);
      if (s.proxmoxVMID) p("proxmoxVMID", s.proxmoxVMID);
      if (s.proxmoxType) p("proxmoxType", s.proxmoxType);
      if (s.namespace) p("namespace", s.namespace);
      if (s.app) p("app", s.app);
      if (s.podSelector != null) p("podSelector", s.podSelector);
      if (s.target) p("target", s.target);
      if (s.statusStyle) p("statusStyle", s.statusStyle);
      if (s.showStats != null) p("showStats", String(s.showStats));
      const ws = (s.widgets || []).filter((w) => w.type || w.fields.length || widgetBlockLines(w).length);
      if (ws.length === 1 && !s.widgetsList) {
        L.push(`${pad(indent + 8)}widget:`);
        emitWidget(ws[0], indent + 10, false, L);
      } else if (ws.length) {
        L.push(`${pad(indent + 8)}widgets:`);
        ws.forEach((w) => emitWidget(w, indent + 10, true, L));
      }
    });
    inside.forEach((x) => emitGroup(x, indent + 4));
  };
  const groups = groupsIn();
  if (!groups.length) L.push("[]");
  groups.forEach((g) => { emitGroup(g, 0); L.push(""); });
  return L.join("\n");
}

function buildBookmarksYaml(cfg: Config): string {
  const L: string[] = ["---", "# bookmarks.yaml", "# https://gethomepage.dev/configs/bookmarks/", ""];
  const groups = cfg.groups.filter((g): g is BookmarkGroup => g.kind === "bookmark");
  if (!groups.length) return L.concat("[]").join("\n");
  groups.forEach((g) => {
    L.push(`- ${qKey(g.name)}:`);
    if (!g.items.length) L.push("    []");
    g.items.forEach((b) => {
      L.push(`    - ${qKey(b.name)}:`);
      const rows: Pair[] = [];
      if (b.elementId) rows.push(["id", b.elementId]);
      if (b.icon) rows.push(["icon", b.icon]);
      else if (b.abbr) rows.push(["abbr", b.abbr]);
      rows.push(["href", b.href || ""]);
      if (b.description) rows.push(["description", b.description]);
      rows.forEach(([k, v], i) => L.push(`        ${i === 0 ? "- " : "  "}${k}: ${k === "icon" ? qIcon(v) : q(v, true)}`));
    });
    L.push("");
  });
  return L.join("\n");
}

function buildWidgetsYaml(cfg: Config): string {
  const L: string[] = ["---", "# widgets.yaml", "# https://gethomepage.dev/configs/info-widgets/", ""];
  if (!cfg.infoWidgets.length) return L.concat("[]").join("\n");
  cfg.infoWidgets.forEach((w) => {
    L.push(`- ${w.type}:`);
    if (w.fields.length) emitFields(w.fields, 4, L);
    L.push("");
  });
  return L.join("\n");
}

function buildSettingsYaml(cfg: Config): string {
  const s = cfg.settings, bg = cfg.background, ql = cfg.quicklaunch;
  const L: string[] = ["---", "# settings.yaml", "# https://gethomepage.dev/configs/settings/", ""];
  const line = (k: string, v: unknown) => L.push(`${k}: ${q(v, true)}`);
  if (s.title) line("title", s.title);
  if (s.description) line("description", s.description);
  if (s.startUrl) line("startUrl", s.startUrl);
  if (s.favicon) line("favicon", s.favicon);
  if (bg.image) {
    if (bg.blur || bg.saturate || bg.brightness || bg.opacity) {
      L.push("background:"); L.push(`  image: ${q(bg.image)}`);
      if (bg.blur) L.push(`  blur: ${q(bg.blur)}`);
      if (bg.saturate) L.push(`  saturate: ${q(bg.saturate)}`);
      if (bg.brightness) L.push(`  brightness: ${q(bg.brightness)}`);
      if (bg.opacity) L.push(`  opacity: ${q(bg.opacity)}`);
    } else line("background", bg.image);
  }
  if (s.cardBlur) line("cardBlur", s.cardBlur);
  if (s.theme) line("theme", s.theme);
  if (s.color) line("color", s.color);
  if (s.headerStyle && s.headerStyle !== "underlined") line("headerStyle", s.headerStyle);
  if (s.iconStyle === "theme") line("iconStyle", "theme");
  if (s.language) line("language", s.language);
  if (s.base) line("base", s.base);
  if (s.target && s.target !== "_blank") line("target", s.target);
  if (s.statusStyle) line("statusStyle", s.statusStyle);
  if (s.instanceName) line("instanceName", s.instanceName);
  if (s.fullWidth) L.push("fullWidth: true");
  if (s.useEqualHeights) L.push("useEqualHeights: true");
  if (s.disableCollapse) L.push("disableCollapse: true");
  if (s.groupsInitiallyCollapsed) L.push("groupsInitiallyCollapsed: true");
  if (Number(s.maxGroupColumns) >= 5) L.push(`maxGroupColumns: ${s.maxGroupColumns}`);
  if (Number(s.maxBookmarkGroupColumns) && (Number(s.maxBookmarkGroupColumns) !== 6 || Number(s.maxGroupColumns) > 6)) L.push(`maxBookmarkGroupColumns: ${s.maxBookmarkGroupColumns}`);
  if (s.bookmarksStyle === "icons") L.push("bookmarksStyle: icons");
  if (s.cardStyle) L.push(`cardStyle: ${s.cardStyle}`);
  if (s.blockStyle) L.push(`blockStyle: ${s.blockStyle}`);
  if (s.font) L.push(`font: ${s.font}`);
  if (s.showStats) L.push("showStats: true");
  if (s.hideVersion) L.push("hideVersion: true");
  if (s.disableUpdateCheck) L.push("disableUpdateCheck: true");
  if (s.hideErrors) L.push("hideErrors: true");
  if (s.disableIndexing) L.push("disableIndexing: true");
  if (cfg.providers.filter(([k]) => k).length) {
    L.push("", "providers:");
    cfg.providers.forEach(([k, v]) => k && L.push(`  ${qKey(k)}: ${q(v)}`));
  }
  if (ql.enabled) {
    L.push("", "quicklaunch:");
    if (ql.provider) L.push(`  provider: ${q(ql.provider)}`);
    if (ql.provider === "custom") {
      if (ql.url) L.push(`  url: ${q(ql.url)}`);
      if (ql.target) L.push(`  target: ${q(ql.target)}`);
      if (ql.suggestionUrl) L.push(`  suggestionUrl: ${q(ql.suggestionUrl)}`);
    }
    if (ql.searchDescriptions) L.push("  searchDescriptions: true");
    if (ql.hideInternetSearch) L.push("  hideInternetSearch: true");
    if (ql.showSearchSuggestions) L.push(`  showSearchSuggestions: ${q(ql.showSearchSuggestions)}`);
    if (ql.hideVisitURL) L.push("  hideVisitURL: true");
    if (ql.mobileButtonPosition) L.push(`  mobileButtonPosition: ${q(ql.mobileButtonPosition)}`);
  }
  L.push("", "layout:");
  const options = (g: Group, indent: number): string[] => {
    const O: string[] = []; const p = pad(indent);
    if (g.style === "row") O.push(`${p}style: row`, `${p}columns: ${g.columns}`);
    else if (g.columns && g.columns !== 3) O.push(`${p}columns: ${g.columns}`);
    if (g.icon) O.push(`${p}icon: ${qIcon(g.icon)}`);
    if (!g.header) O.push(`${p}header: false`);
    if (g.tab && !g.parent) O.push(`${p}tab: ${q(g.tab)}`);
    if (g.initiallyCollapsed != null) O.push(`${p}initiallyCollapsed: ${g.initiallyCollapsed}`);
    /* the two options of one kind only: the entry can belong to a group of each kind */
    const shared = childGroups(cfg.groups, g.parent).filter((x) => x.name === g.name);
    if (shared.some((x) => x.kind === "bookmark" && x.iconsOnly)) O.push(`${p}iconsOnly: true`);
    const equal = shared.find((x) => x.kind === "service")?.useEqualHeights;
    if (equal != null) O.push(`${p}useEqualHeights: ${equal}`);
    layoutGroups(cfg, g).forEach((x) => O.push(`${p}${qKey(x.name)}:`, ...options(x, indent + 2)));
    return O;
  };
  layoutGroups(cfg).forEach((g) => {
    L.push(`  ${qKey(g.name)}:`);
    L.push(...options(g, 4));
  });
  return L.join("\n");
}

