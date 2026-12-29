import { parse } from 'yaml';
import { INFO_WIDGETS } from './catalog';
import { q, qKey } from './build';
import type { AdditionalField, Bookmark, Config, DockerServer, DynamicMap, Group, GroupKind, HlField, HlRule, InfoWidget, Kubernetes, Mapping, MappingKey, Pair, ProxmoxNode, Remap, Service, Widget } from './types';

export const uid = () => Math.random().toString(36).slice(2, 9);
/* Insert the element directly after position i */
export const insertAfter = <T>(arr: T[], i: number, el: T): T[] => [...arr.slice(0, i + 1), el, ...arr.slice(i + 1)];

/* Make names unique: "Media" becomes "Media (2)", then "(3)" and so on.
   An existing counter is cut off beforehand so that no chains build up. */
export function uniqueName(base: unknown, taken: string[]): string {
  const clean = String(base || "").replace(/\s*\(\d+\)\s*$/, "").trim() || "Kopie";
  if (!taken.includes(clean)) return clean;
  let n = 2;
  while (taken.includes(`${clean} (${n})`)) n++;
  return `${clean} (${n})`;
}

/* Deep copies with new internal ids so that lists in the editor do not collide */
export const cloneMapping = (m: Mapping): Mapping => ({
  ...m, id: uid(),
  remap: (m.remap || []).map((r) => ({ ...r })),
  additionalField: m.additionalField ? { ...m.additionalField } : null,
});
export const cloneWidget = (w: Widget): Widget => ({
  ...w, id: uid(),
  fields: copyPairs(w.fields), headers: copyPairs(w.headers),
  mappings: (w.mappings || []).map(cloneMapping),
  dynamic: w.dynamic ? { ...w.dynamic } : null,
  highlight: (w.highlight || []).map((f) => ({ ...f, id: uid(), rules: (f.rules || []).map((r) => ({ ...r, id: uid() })) })),
});
export const cloneItem = <T extends Service | Bookmark>(it: T, name: string): T => ({ ...it, id: uid(), name, ...('widgets' in it ? { widgets: (it.widgets || []).map(cloneWidget) } : {}) });
/** Groups directly inside `parent`, without it the top level, in their order */
export const childGroups = (groups: readonly Group[], parent?: string): Group[] => groups.filter((g) => g.parent === parent);
/** The group and everything nested in it, at any depth */
export const groupTree = (groups: readonly Group[], g: Group): Group[] => [g, ...childGroups(groups, g.id).flatMap((x) => groupTree(groups, x))];
/** Groups nested in `g` as the layout in settings.yaml sees them: a services and a bookmarks group of the same name share one entry there */
export const layoutChildren = (groups: readonly Group[], g: Group): Group[] =>
  childGroups(groups, g.parent).filter((x) => x.name === g.name).flatMap((x) => childGroups(groups, x.id));
/** Change a group. Options of the layout also go to the others with its name, as they share one entry in settings.yaml */
export function patchGroup(groups: readonly Group[], id: string, patch: Partial<Group>): Group[] {
  const g = groups.find((x) => x.id === id);
  const shared = Object.fromEntries(Object.entries(patch).filter(([k]) => LAYOUT_OPTIONS.includes(k)));
  return groups.map((x) => (x.id === id ? { ...x, ...patch } : g && x.name === g.name && x.parent === g.parent ? { ...x, ...shared } : x) as Group);
}
/**
 * After a rename or a move: groups of one name on one level share one entry in the layout. The group takes over the options of
 * the one already there and stands behind it, so that this entry stays in the file and not that of the group that joined.
 */
export function joinLayout(groups: readonly Group[], id: string): Group[] {
  const g = groups.find((x) => x.id === id);
  const there = groups.find((x) => x !== g && x.name === g?.name && x.parent === g.parent);
  if (!g || !there) return [...groups];
  const rest = groups.filter((x) => x !== g);
  const shared = Object.fromEntries(Object.entries(there).filter(([k]) => LAYOUT_OPTIONS.includes(k)));
  return insertAfter(rest, rest.indexOf(there), { ...g, ...shared } as Group);
}
/** Options homepage reads from a group in the layout. Nested groups stand next to them there, so none can have such a name: the key is taken */
const LAYOUT_OPTIONS = ["style", "columns", "icon", "header", "tab", "initiallyCollapsed", "iconsOnly", "useEqualHeights"];
export const isLayoutOption = (name: string): boolean => LAYOUT_OPTIONS.includes(name.trim());
/** Put a group into another one (or to the top level), at the end there. Not possible: into itself or something nested in it, or with the name of a layout option */
export function nestGroup(groups: readonly Group[], id: string, parent?: string): Group[] {
  const g = groups.find((x) => x.id === id);
  if (!g || g.kind !== 'service' || g.parent === parent || (parent && isLayoutOption(g.name)) || groupTree(groups, g).some((x) => x.id === parent)) return [...groups];
  return joinLayout([...groups.filter((x) => x !== g), { ...g, parent }], id);
}
/** Copy of a group with everything nested in it, the copy itself comes first */
export function cloneGroup(groups: readonly Group[], g: Group, name: string, taken = groups.map((x) => x.name)): Group[] {
  taken.push(name);
  const copy = { ...g, id: uid(), name, items: (g.items as Array<Service | Bookmark>).map((it) => cloneItem(it, it.name)) } as Group;
  return [copy, ...childGroups(groups, g.id).flatMap((x) => cloneGroup(groups, { ...x, parent: copy.id } as Group, uniqueName(x.name, taken), taken))]; // homepage finds groups by name alone, at any depth
}

/* Copy key-value pairs so that templates are not shared and modified */
export const copyPairs = (pairs?: Pair[] | null): Pair[] => (pairs || []).map(([k, v]): Pair => [k, v]);
/** Keys whose value is lost when `after` replaces `before`. Empty rows and the `placeholders` (example values of a template) do not count. */
export const lostKeys = (before: Pair[], after: Pair[], placeholders: Pair[] = []): string[] => {
  const kept = [...after, ...placeholders];
  return [...new Set(before.filter(([k, v]) => k.trim() && v.trim() && !kept.some(([a, b]) => a === k.trim() && b === v)).map(([k]) => k.trim()))];
};
export const newWidget = (): Widget => ({ id: uid(), type: "", fields: [], headers: [], block: "", requestBody: "", mappingsMode: "list", mappings: [], dynamic: null, highlight: [] });
export const newHlRule = (kind = "numeric"): HlRule => ({ id: uid(), kind, level: "warn", when: kind === "numeric" ? "gte" : "equals", value: "", min: "", max: "", negate: false, caseSensitive: false, flags: "" });
export const newHlField = (): HlField => ({ id: uid(), field: "", valueOnly: false, rules: [newHlRule()] });
export const newMapping = (): Mapping => ({ id: uid(), raw: "", field: "", label: "", format: "", locale: "", dateStyle: "", timeStyle: "", style: "", numeric: "", prefix: "", suffix: "", scale: "", remap: [], additionalField: null });

/* Values from https://gethomepage.dev/widgets/services/customapi/ */
export const CA_FORMATS = ["text", "number", "float", "percent", "duration", "bytes", "bitrate", "size", "date", "relativeDate"];
export const CA_DISPLAY = ["block", "list", "dynamic-list"];
export const CA_DATESTYLES = ["full", "long", "medium", "short"];
export const CA_RELSTYLES = ["long", "short", "narrow"];
export const CA_NUMERIC = ["always", "auto"];
export const CA_COLORS = ["theme", "adaptive", "black", "white"];
const CA_MAPPING_KEYS: MappingKey[] = ["field", "label", "format", "locale", "dateStyle", "timeStyle", "style", "numeric", "prefix", "suffix", "scale"];

/* The lines come from stringify (blockText in parse.ts): a quoted value is complete on its line, there are no comments */
const unqv = (v: string): string => { const x = v.trim(); return /^["']/.test(x) ? String(parse(x)) : x; };

/* Items of a group, regardless of whether they are services or bookmarks */
export const itemsOf = (g: Group): Array<Service | Bookmark> => g.items;

/* Number of leading spaces */
const indentOf = (s: string): number => s.length - s.trimStart().length;

/* Extract mappings and requestBody from the raw widget block. */
function splitWidgetBlock(block: unknown) {
  const lines = String(block || "").split("\n");
  const out: { mappings: string[] | null; requestBody: string[] | null; highlight: string[] | null; rest: string[] } = { mappings: null, requestBody: null, highlight: null, rest: [] };
  let cur: 'mappings' | 'requestBody' | 'highlight' | null = null;
  lines.forEach((l) => {
    if (!l.trim()) { if (cur) (out[cur] as string[]).push(""); else out.rest.push(l); return; }
    const indent = indentOf(l);
    const m = l.trim().match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    const isTopKey = indent === 0 && m && !l.trim().startsWith("-");
    if (isTopKey) {
      if (m[1] === "mappings" || m[1] === "requestBody" || m[1] === "highlight") {
        cur = m[1];
        out[cur] = m[2] ? [m[2]] : [];
        return;
      }
      cur = null; out.rest.push(l); return;
    }
    if (cur) (out[cur] as string[]).push(l.replace(/^ {1,2}/, "")); else out.rest.push(l);
  });
  /* requestBody is written back as it is: take off the indentation all its lines share, not only that of the first */
  const rbIndent = Math.min(...(out.requestBody || []).filter((l) => l.trim()).map(indentOf));
  if (out.requestBody && rbIndent > 0 && rbIndent < Infinity) out.requestBody = out.requestBody.map((l) => l.slice(rbIndent));
  return {
    mappings: out.mappings ? out.mappings.join("\n") : null,
    requestBody: out.requestBody ? out.requestBody.join("\n").trim() : null,
    highlight: out.highlight ? out.highlight.join("\n") : null,
    rest: out.rest.join("\n").replace(/\n+$/, ""),
  };
}

/* Split a mappings block. List for block and list, mapping for dynamic-list. */
function parseMappingsText(text: unknown): { mode: string; entries: Mapping[]; map: DynamicMap | null } {
  const lines = String(text || "").split("\n")
    .map((l) => l.replace(/\s+$/, ""))
    .filter((l) => l.trim() && !l.trim().startsWith("#"));
  if (!lines.length) return { mode: "list", entries: [], map: null };
  const first = lines[0].trim();
  if (!first.startsWith("- ")) {
    const map: DynamicMap = {};
    lines.forEach((l) => { const m = l.trim().match(/^([A-Za-z0-9_]+):\s*(.*)$/); if (m && m[2] !== "") map[m[1]] = unqv(m[2]); });
    return { mode: "dynamic", entries: [], map };
  }
  const base = indentOf(lines[0]);
  const chunks: string[][] = []; let cur: string[] | null = null;
  lines.forEach((l) => {
    const indent = indentOf(l);
    if (indent === base && l.trim().startsWith("- ")) { cur = [l.trim().slice(2)]; chunks.push(cur); }
    else if (cur) cur.push(l.slice(Math.min(indent, base + 2)));
  });
  const entries = chunks.map((chunk) => {
    const m = newMapping();
    let sub: string | null = null, subIndent = 0, unsupported = false;
    chunk.forEach((line) => {
      const indent = indentOf(line);
      const t = line.trim();
      if (sub && indent > subIndent) {
        if (sub === "remap") {
          if (t.startsWith("- ")) {
            const kv = t.slice(2).match(/^([A-Za-z0-9_]+):\s*(.*)$/);
            const r: Remap = { value: "", any: false, to: "" };
            if (kv) { if (kv[1] === "any") r.any = true; else r.value = unqv(kv[2]); }
            m.remap.push(r);
          } else {
            const kv = t.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
            if (kv && m.remap.length) {
              const r = m.remap[m.remap.length - 1];
              if (kv[1] === "to") r.to = unqv(kv[2]);
              else if (kv[1] === "any") r.any = true;
              else if (kv[1] === "value") r.value = unqv(kv[2]);
            }
          }
        } else if (sub === "additionalField") {
          const kv = t.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
          if (kv) { const af: AdditionalField = m.additionalField || { field: "", color: "", format: "" }; m.additionalField = af; if (kv[1] === "field" || kv[1] === "color" || kv[1] === "format") af[kv[1]] = unqv(kv[2]); }
        } else unsupported = true;
        return;
      }
      sub = null;
      const kv = t.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
      if (!kv) { unsupported = true; return; }
      const key = kv[1], val = kv[2];
      if (val === "") {
        if (key === "remap") { sub = "remap"; subIndent = indent; return; }
        if (key === "additionalField") { sub = "additionalField"; subIndent = indent; m.additionalField = { field: "", color: "", format: "" }; return; }
        unsupported = true; sub = "unknown"; subIndent = indent; return;
      }
      if ((CA_MAPPING_KEYS as string[]).includes(key)) m[key as MappingKey] = unqv(val);
      else unsupported = true;
    });
    if (unsupported) { const r = newMapping(); r.raw = chunk.map((l, i) => (i === 0 ? "- " + l : "  " + l)).join("\n"); return r; }
    return m;
  });
  return { mode: "list", entries, map: null };
}

/* Split the highlight block: per field key valueOnly plus lists under numeric and string. */
function parseHighlightText(text: unknown): HlField[] {
  const lines = String(text || "").split("\n")
    .map((l) => l.replace(/\s+$/, ""))
    .filter((l) => l.trim() && !l.trim().startsWith("#"));
  const out: HlField[] = [];
  let field: HlField | null = null, kind: string | null = null, rule: HlRule | null = null, baseIndent: number | null = null;
  lines.forEach((raw) => {
    const indent = indentOf(raw);
    const t = raw.trim();
    const kv = t.replace(/^-\s+/, "").match(/^([A-Za-z0-9_"'.\-]+):\s*(.*)$/);
    if (!kv) return;
    const key = unqv(kv[1]); const val = kv[2].trim();
    if (baseIndent === null) baseIndent = indent;
    if (indent === baseIndent && val === "") {
      field = { id: uid(), field: key, valueOnly: false, rules: [] };
      out.push(field); kind = null; rule = null; return;
    }
    if (!field) return;
    if (key === "valueOnly") { field.valueOnly = val === "true"; return; }
    if ((key === "numeric" || key === "string") && val === "") { kind = key; rule = null; return; }
    if (t.startsWith("- ")) {
      rule = { ...newHlRule(kind || "numeric"), when: "", value: "" };
      field.rules.push(rule);
    }
    if (!rule) return;
    if (key === "level") rule.level = val;
    else if (key === "when") rule.when = val;
    else if (key === "value") rule.value = unqv(val);
    else if (key === "min") rule.min = unqv(val);
    else if (key === "max") rule.max = unqv(val);
    else if (key === "negate") rule.negate = val === "true";
    else if (key === "caseSensitive") rule.caseSensitive = val === "true";
    else if (key === "flags") rule.flags = unqv(val);
  });
  return out.filter((f) => f.field);
}

/* Generate lines for the highlight block, without leading indentation. */
function highlightLines(list: HlField[] | null | undefined): string[] {
  const L: string[] = [];
  (list || []).forEach((f) => {
    if (!f.field) return;
    const numeric = (f.rules || []).filter((r) => r.kind === "numeric" && r.when);
    const string = (f.rules || []).filter((r) => r.kind === "string" && r.when);
    if (!numeric.length && !string.length && !f.valueOnly) return;
    L.push(`  ${qKey(f.field)}:`);
    if (f.valueOnly) L.push("    valueOnly: true");
    ([["numeric", numeric], ["string", string]] as Array<[string, HlRule[]]>).forEach(([name, rules]) => {
      if (!rules.length) return;
      L.push(`    ${name}:`);
      rules.forEach((r) => {
        const rows = [`level: ${r.level}`, `when: ${r.when}`];
        if (r.when === "between" || r.when === "outside") {
          if (r.min !== "") rows.push(`min: ${q(r.min)}`);
          if (r.max !== "") rows.push(`max: ${q(r.max)}`);
        } else if (r.value !== "") rows.push(`value: ${q(r.value)}`);
        if (r.negate) rows.push("negate: true");
        if (r.kind === "string" && r.caseSensitive) rows.push("caseSensitive: true");
        if (r.kind === "string" && r.flags) rows.push(`flags: ${q(r.flags)}`);
        rows.forEach((row, i) => L.push((i === 0 ? "      - " : "        ") + row));
      });
    });
  });
  return L.length ? ["highlight:", ...L] : [];
}

/* Convert a widget into the model after reading. */
/* Returns a new widget object, the original stays untouched. */
export function structureWidget(input: Partial<Widget>): Widget {
  const w = { ...input } as Widget;
  w.requestBody = w.requestBody || "";
  w.mappings = w.mappings || [];
  w.mappingsMode = w.mappingsMode || "list";
  w.dynamic = w.dynamic || null;
  w.highlight = w.highlight || [];
  if (!w.block) return w;
  const parts = splitWidgetBlock(w.block);
  w.block = parts.rest;
  if (parts.requestBody != null) w.requestBody = parts.requestBody;
  if (parts.highlight != null) w.highlight = parseHighlightText(parts.highlight);
  if (parts.mappings != null) {
    const parsed = parseMappingsText(parts.mappings);
    w.mappingsMode = parsed.mode;
    if (parsed.mode === "dynamic") w.dynamic = parsed.map;
    else w.mappings = parsed.entries;
  }
  return w;
}

/** Everything set on a widget besides its type, as pairs: the fields, the headers and each nested block under its key. */
export function widgetPairs(w: Widget): Pair[] {
  const pairs = copyPairs(w.fields);
  const headers = w.headers.filter(([k]) => k).map((h) => h.join(": "));
  if (headers.length) pairs.push(["headers", headers.join("\n")]);
  let block: Pair | undefined;
  for (const line of widgetBlockLines(w)) {
    const m = /^([^\s#-][^:]*):(.*)$/.exec(line);
    if (m) pairs.push((block = [m[1], line]));
    else if (block) block[1] += "\n" + line;
  }
  return pairs;
}

/** Names of the options that are in the YAML block of a widget */
export const blockKeys = (w: Pick<Widget, 'block'>): string[] => [...String(w.block || '').matchAll(/^([^\s#:-][^:\n]*):(?=\s|$)/gm)].map((m) => m[1]);

/** Generate all nested lines of a widget, without leading indentation. */
export function widgetBlockLines(w: Widget): string[] {
  const L: string[] = [];
  const rb = String(w.requestBody || "").trim();
  if (rb) {
    if (rb.includes("\n") || /^[A-Za-z0-9_"']+\s*:/.test(rb)) { L.push("requestBody:"); rb.split("\n").forEach((l) => L.push("  " + l)); }
    else L.push(`requestBody: ${q(rb, true)}`);
  }
  if (w.mappingsMode === "dynamic") {
    const d = w.dynamic || {};
    const keys = ["items", "name", "label", "limit", "format", "target"].filter((k) => d[k]);
    if (keys.length) { L.push("mappings:"); keys.forEach((k) => L.push(`  ${k}: ${q(d[k])}`)); }
  } else if ((w.mappings || []).length) {
    const out: string[] = [];
    w.mappings.forEach((m) => {
      if (m.raw && m.raw.trim()) { m.raw.trim().split("\n").forEach((l) => out.push("  " + l)); return; }
      const rows: string[] = [];
      CA_MAPPING_KEYS.forEach((k) => { if (m[k]) rows.push(`${k}: ${q(m[k])}`); });
      if ((m.remap || []).length) {
        rows.push("remap:");
        m.remap.forEach((r) => {
          rows.push(r.any ? "  - any: true" : `  - value: ${q(r.value)}`);
          rows.push(`    to: ${q(r.to)}`);
        });
      }
      const af = m.additionalField;
      if (af && (af.field || af.color || af.format)) {
        rows.push("additionalField:");
        (["field", "color", "format"] as const).forEach((k) => { if (af[k]) rows.push(`  ${k}: ${q(af[k])}`); });
      }
      if (!rows.length) return;
      rows.forEach((r, i) => out.push((i === 0 ? "  - " : "    ") + r));
    });
    if (out.length) { L.push("mappings:"); out.forEach((l) => L.push(l)); }
  }
  highlightLines(w.highlight).forEach((l) => L.push(l));
  if (String(w.block || "").trim()) String(w.block).trim().split("\n").forEach((l) => L.push(l));
  return L;
}

/** Does the group start collapsed? The value on the group wins over the global setting (homepage: layout.initiallyCollapsed ?? groupsInitiallyCollapsed). */
export const startsCollapsed = (g: { initiallyCollapsed?: boolean | null }, s: { groupsInitiallyCollapsed: boolean }): boolean => g.initiallyCollapsed ?? s.groupsInitiallyCollapsed;

export const newService = (name = "Service"): Service => ({ id: uid(), name, elementId: "", href: "", description: "", icon: "", ping: "", siteMonitor: "", server: "", container: "", target: "", statusStyle: "", showStats: null, proxmoxNode: "", proxmoxVMID: "", proxmoxType: "", namespace: "", app: "", podSelector: null, widgets: [] });
/** Address of a new bookmark: with an empty one homepage shows an error instead of the whole group */
export const NEW_HREF = "https://example.com";
export const newBookmark = (name = "Bookmark", href = ""): Bookmark => ({ id: uid(), name, elementId: "", abbr: "", href, icon: "", description: "" });
export const newGroup = (name: string, kind: GroupKind = "service"): Group => ({ id: uid(), kind, name, icon: "", style: "columns", columns: 3, header: true, tab: "", initiallyCollapsed: null, iconsOnly: false, useEqualHeights: null, items: [kind === "service" ? newService("Service 1") : newBookmark("Bookmark 1", NEW_HREF)] } as Group);
/* Docker servers for docker.yaml. Keys according to src/utils/config/docker.js:
   socket, or host with port, protocol, tls and headers, plus swarm. */
export const newDockerServer = (name = "my-docker"): DockerServer => ({
  id: uid(), name, mode: "socket", socket: "/var/run/docker.sock",
  host: "", port: "", protocol: "", swarm: false, headers: [],
  tlsCa: "", tlsCert: "", tlsKey: "",
});

export const newProxmoxNode = (name = "pve"): ProxmoxNode => ({ id: uid(), name, url: "", token: "", secret: "" });
export const emptyKubernetes = (): Kubernetes => ({ mode: "", ingress: null, traefik: null, gateway: null });

export const newInfoWidget = (type: string): InfoWidget => { const p = INFO_WIDGETS.find((w) => w.type === type); return { id: uid(), type, fields: p ? copyPairs(p.fields) : [] }; };

export const DEFAULT_CONFIG: Config = {
  settings: {
    title: "Mein Homelab", description: "", startUrl: "", favicon: "", theme: "dark", color: "slate",
    headerStyle: "underlined", iconStyle: "gradient", target: "_blank", statusStyle: "",
    language: "de", base: "", instanceName: "", cardBlur: "",
    fullWidth: false, useEqualHeights: false, disableCollapse: false, groupsInitiallyCollapsed: false,
    maxGroupColumns: 4, maxBookmarkGroupColumns: 6, bookmarksStyle: "", cardStyle: "", blockStyle: "", font: "",
    hideVersion: false, disableUpdateCheck: false, showStats: false, hideErrors: false, disableIndexing: false,
  },
  background: { image: "", blur: "", saturate: "", brightness: "", opacity: "" },
  quicklaunch: { enabled: false, provider: "", url: "", target: "", suggestionUrl: "", searchDescriptions: false, hideInternetSearch: false, showSearchSuggestions: false, hideVisitURL: false, mobileButtonPosition: "" },
  providers: [],
  infoWidgets: [
    { id: uid(), type: "resources", fields: [["label", "System"], ["cpu", "true"], ["memory", "true"], ["disk", "/"]] },
    { id: uid(), type: "search", fields: [["provider", "duckduckgo"], ["target", "_blank"]] },
    { id: uid(), type: "openmeteo", fields: [["label", "Beispielstadt"], ["latitude", "50.0"], ["longitude", "10.0"], ["units", "metric"], ["cache", "5"]] },
  ],
  groups: [
    { id: uid(), kind: "service", name: "Media", icon: "mdi-play-circle", style: "row", columns: 3, header: true, tab: "", initiallyCollapsed: null, iconsOnly: false, useEqualHeights: null,
      items: [
        { ...newService("Sonarr"), icon: "sonarr.png", href: "http://sonarr.host:8989", description: "Serienverwaltung", siteMonitor: "http://sonarr.host:8989",
          widgets: [{ ...newWidget(), type: "sonarr", fields: [["url", "http://sonarr.host:8989"], ["key", "${SONARR_API_KEY}"]] }] },
        { ...newService("Radarr"), icon: "radarr.png", href: "http://radarr.host:7878", description: "Filmverwaltung",
          widgets: [{ ...newWidget(), type: "radarr", fields: [["url", "http://radarr.host:7878"], ["key", "${RADARR_API_KEY}"]] }] },
        { ...newService("Jellyfin"), icon: "jellyfin.png", href: "http://jellyfin.host:8096", description: "Streaming", ping: "jellyfin.host" },
      ] },
    { id: uid(), kind: "service", name: "Infrastruktur", icon: "mdi-server", style: "columns", columns: 2, header: true, tab: "", initiallyCollapsed: null, iconsOnly: false, useEqualHeights: null,
      items: [
        { ...newService("Proxmox"), icon: "proxmox.png", href: "https://pve.host:8006", description: "Virtualisierung", server: "pve" },
        { ...newService("Pi-hole"), icon: "pi-hole.png", href: "http://pihole.host/admin", description: "DNS Filter", ping: "192.168.1.2" },
      ] },
    { id: uid(), kind: "bookmark", name: "Links", icon: "", style: "columns", columns: 1, header: true, tab: "", initiallyCollapsed: null, iconsOnly: false, useEqualHeights: null,
      items: [
        { ...newBookmark("GitHub"), abbr: "GH", href: "https://github.com/" },
        { ...newBookmark("Doku"), icon: "si-readthedocs", href: "https://gethomepage.dev/", description: "homepage Dokumentation" },
      ] },
  ],
  customCss: "/* your own rules, e.g. by the id of a service */\n",
  customJs: "// eigenes Javascript, auf eigene Gefahr\n",
  dockerServers: [],
  proxmoxNodes: [],
  kubernetes: emptyKubernetes(),
  raw: {},
  snap: {},
};


/* Starting point when loading an existing homepage configuration: nothing prefilled, so that
   publishing adds no values (e.g. language, theme) that are not in the files.
   DEFAULT_CONFIG stays the example for the "Reset" button. */
export function emptyConfig(): Config {
  const c = structuredClone(DEFAULT_CONFIG);
  return {
    ...c,
    settings: { ...c.settings, title: "", theme: "", color: "", language: "" },
    infoWidgets: [], groups: [], customCss: "", customJs: "", dockerServers: [], raw: {}, snap: {}, snapIds: {},
  };
}
