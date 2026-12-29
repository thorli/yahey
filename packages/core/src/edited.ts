// Files edited as text. cfg.raw stays the live text, cfg.edited holds the edited one; snap and snapIds then belong to it.
import { isMap, isScalar, isSeq, parseDocument } from 'yaml';
import { buildAll, entryIds } from './build';
import { childGroups, emptyConfig, itemsOf } from './model';
import { homepageProblem, isEmptyYaml, isYamlName } from './normalize';
import { applyImportBatch, applyImportFile } from './parse';
import type { Translate } from './parse';
import { patchYaml } from './patch';
import type { PatchIds, PatchResult } from './patch';
import type { Config, FileTexts, Group } from './types';

/** Ids of the entries for the merge, undefined if the state at import time does not have them (older draft) */
export function patchIds(cfg: Config, name: string): PatchIds | undefined {
  const base = cfg.snapIds?.[name];
  const gen = entryIds(cfg)[name];
  return base && gen ? { base, gen } : undefined;
}

/** Why the editor cannot read a file, undefined if it can */
export const fileError = (name: string, text: string, t: Translate): string | undefined => applyImportFile(emptyConfig(), name, text, t, name).msgs.find((m) => m.level === 'err')?.text;

function patched(cfg: Config, name: string, generated: string): PatchResult {
  const from = cfg.edited?.[name] ?? cfg.raw[name]; const snap = cfg.snap[name];
  return isYamlName(name) && from !== undefined && snap !== undefined ? patchYaml(from, snap, generated, patchIds(cfg, name)) : { text: generated, preserved: true };
}

/** The file as it would be written now: the live or edited text plus the changes made in the forms */
export const workingText = (cfg: Config, name: string, generated: string): string => patched(cfg, name, generated).text;

/* What is read again when a file is edited. Columns, tab and icon of the groups come from settings.yaml, so those three belong together.
   Everything else stays as it is, with its ids, unfinished rows and pending changes */
const LINKED = ['services.yaml', 'bookmarks.yaml', 'settings.yaml'];
function readAgain(name: string, next: Config, cfg: Config): Partial<Config> {
  switch (name) {
    case 'widgets.yaml': return { infoWidgets: next.infoWidgets };
    case 'docker.yaml': return { dockerServers: next.dockerServers };
    case 'kubernetes.yaml': return { kubernetes: next.kubernetes };
    case 'proxmox.yaml': return { proxmoxNodes: next.proxmoxNodes };
    default: return {
      groups: next.groups, settings: next.settings, background: next.background, quicklaunch: next.quicklaunch,
      providers: name === 'settings.yaml' ? next.providers : [...next.providers, ...cfg.providers.filter(([k]) => !k.trim())],
    };
  }
}

/** The files whose pending form changes lose comments or unknown keys. applyEditedText for `name` takes their text over as it is, from then on nothing reports the loss */
export function lossyFiles(cfg: Config, name: string): string[] {
  const built = buildAll(cfg) as FileTexts;
  return (LINKED.includes(name) ? LINKED : [name]).filter((n) => !patched(cfg, n, built[n]).preserved);
}

/** Entries read again keep the id they had, found by name (the first with the first of that name): the list keeps its open groups and the selection */
function keepIds(next: Config, cfg: Config): Config {
  const ids = new Map<string, string>();
  const pair = <T extends { id: string }>(now: readonly T[], was: readonly T[], key: (x: T) => string) => {
    const left = [...was];
    for (const n of now) {
      const i = left.findIndex((o) => key(o) === key(n));
      if (i >= 0) ids.set(n.id, left.splice(i, 1)[0].id);
    }
  };
  const walk = (now: Group[], was: Group[]) => {
    pair(now, was, (g) => `${g.kind} ${g.name}`);
    for (const g of now) {
      const old = was.find((o) => o.id === ids.get(g.id));
      if (!old) continue;
      pair(itemsOf(g), itemsOf(old), (it) => it.name);
      walk(childGroups(next.groups, g.id), childGroups(cfg.groups, old.id));
    }
  };
  walk(childGroups(next.groups), childGroups(cfg.groups));
  pair(next.infoWidgets, cfg.infoWidgets, (w) => w.type);
  const kept = <T extends { id: string }>(x: T): T => ({ ...x, id: ids.get(x.id) ?? x.id });
  const groups = next.groups.map((g) => ({ ...kept(g), items: itemsOf(g).map(kept), ...(g.parent && { parent: ids.get(g.parent) ?? g.parent }) }) as Group);
  const out = { ...next, groups, infoWidgets: next.infoWidgets.map(kept) };
  return { ...out, snapIds: entryIds(out) };
}

/** Where the change from one text to the next ends, as a position in the new one: a pasted entry starts with spaces that still look like the one above */
export function changeEnd(before: string, after: string): number {
  let start = 0; let i = after.length; let j = before.length;
  while (start < i && after[start] === before[start]) start++;
  while (i > start && j > start && after[i - 1] === before[j - 1]) { i--; j--; }
  return Math.max(start, i - 1);
}

/** The entry of the list a position in the text of a file belongs to: a group, an item in it or an info widget. null: none, such as a title in settings.yaml */
export function entryAt(cfg: Config, name: string, text: string, pos: number): { groupId: string; itemId: string | null } | { infoId: string } | null {
  /* the names on the way to the position; in each list or mapping the last one that starts before it */
  const path: string[] = []; let top = -1;
  let node: unknown = parseDocument(text).contents;
  while (isSeq(node) || isMap(node)) {
    const pairs = isMap(node) ? node.items : node.items.flatMap((x) => (isMap(x) ? x.items : []));
    const at = pairs.findLastIndex((p) => isScalar(p.key) && !!p.key.range && p.key.range[0] <= pos);
    if (at < 0) break;
    if (!path.length) top = at;
    path.push(String((pairs[at].key as { value: unknown }).value));
    node = pairs[at].value;
  }
  if (name === 'widgets.yaml') return cfg.infoWidgets[top] ? { infoId: cfg.infoWidgets[top].id } : null;
  const layout = name === 'settings.yaml';
  if (layout && path.shift() !== 'layout') return null;
  const kind = name === 'services.yaml' ? 'service' : name === 'bookmarks.yaml' ? 'bookmark' : null;
  if (!kind && !layout) return null;
  /* shortcut: of several entries with one name the first is taken, count them if that ever matters */
  let group: Group | undefined;
  for (const step of path) {
    const inner = childGroups(cfg.groups, group?.id).find((g) => g.name === step && (layout || g.kind === kind));
    if (inner) { group = inner; continue; }
    const item = !layout && group ? itemsOf(group).find((it) => it.name === step) : undefined;
    return group ? { groupId: group.id, itemId: item?.id ?? null } : null;
  }
  return group ? { groupId: group.id, itemId: null } : null;
}

/** Take over a text edited by hand. Text the editor cannot read is refused, the configuration then stays the same. */
export function applyEditedText(cfg: Config, name: string, source: string, t: Translate): { cfg: Config; error: string | null } {
  const built = buildAll(cfg) as FileTexts;
  /* a text field turns \r\n into \n */
  const text = workingText(cfg, name, built[name]).includes('\r\n') ? source.replace(/\r?\n/g, '\r\n') : source;
  if (name === 'custom.css') return { cfg: { ...cfg, customCss: text }, error: null };
  if (name === 'custom.js') return { cfg: { ...cfg, customJs: text }, error: null };

  const texts: FileTexts = {};
  for (const n of LINKED.includes(name) ? LINKED : [name]) {
    const from = cfg.edited?.[n] ?? cfg.raw[n];
    const now = n === name ? text : workingText(cfg, n, built[n]);
    /* A broken file nobody touched stays as it is. One broken by a pending form change (the same key twice) would come back empty */
    const error = n === name || now !== from ? fileError(n, now, t) : undefined;
    if (error) return { cfg, error };
    const problem = n === name && isYamlName(n) ? homepageProblem(n, now) : undefined;
    if (problem) return { cfg, error: t(`problem.${problem.code}`, problem.params) };
    if (from !== undefined || !(n === name ? !now.trim() : isEmptyYaml(now))) texts[n] = now;
  }
  const next = keepIds(applyImportBatch(emptyConfig(), Object.entries(texts).map(([n, x]) => ({ name: n, text: x })), t).cfg, cfg);
  const ids = Object.fromEntries(Object.entries(next.snapIds!).filter(([n]) => texts[n] !== undefined));
  return {
    error: null,
    cfg: {
      ...cfg, ...readAgain(name, next, cfg),
      snap: { ...cfg.snap, ...next.snap }, snapIds: { ...cfg.snapIds, ...ids },
      edited: Object.fromEntries(Object.entries({ ...cfg.edited, ...texts }).filter(([n, x]) => x !== cfg.raw[n])),
    },
  };
}

/** Files read in on top of the live ones, as a change that can still be published: an imported file counts as edited text,
    so its comments and the order of its keys go along. `next` is the result of applyImportBatch or applyImportFile on `cfg` */
export function importedOverLive(cfg: Config, next: Config, t: Translate): Config {
  const out: Config = { ...next, raw: cfg.raw, snap: { ...cfg.snap }, snapIds: { ...cfg.snapIds }, edited: { ...cfg.edited } };
  const edited = out.edited!; const snapIds = out.snapIds!;
  const taken = Object.keys(next.raw).filter((n) => isYamlName(n)
    && (next.raw[n] !== cfg.raw[n] || (cfg.edited?.[n] !== undefined && next.edited?.[n] === undefined))
    /* an unreadable file changed nothing, and what homepage could not load is written anew from the entries */
    && !fileError(n, next.raw[n], t) && !homepageProblem(n, next.raw[n]));
  for (const n of taken) {
    edited[n] = next.raw[n]; out.snap[n] = next.snap[n]; snapIds[n] = next.snapIds![n];
  }
  if (taken.includes('settings.yaml')) {
    /* Settings the file does not have stay as they were. They only count as a change against what the file alone says */
    const alone = LINKED.map((n) => ({ name: n, text: n === 'settings.yaml' ? next.raw[n] : edited[n] ?? cfg.raw[n] })).filter((f) => f.text !== undefined);
    out.snap['settings.yaml'] = applyImportBatch(emptyConfig(), alone, t).cfg.snap['settings.yaml'];
    delete snapIds['settings.yaml'];
  }
  for (const n of taken) if (edited[n] === cfg.raw[n]) delete edited[n];
  return out;
}
