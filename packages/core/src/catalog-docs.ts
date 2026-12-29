/* Reads homepage's docs pages for service widgets and works out what they add to the catalog.
   No runtime imports, so that Node can load this file directly. */
import type { CatalogEntry, InfoWidgetEntry, OptionInfo } from './catalog';

export interface ServiceDoc { slug: string; title: string; type: string | null; allowed: string[] | null; f: Array<[string, string]>; b: string; raw: string; opts: Record<string, OptionInfo> }
export interface InfoDoc { slug: string; title: string; type: string; fields: Array<[string, string]>; raw: string; opts: Record<string, OptionInfo> }

const stripQuotes = (s: string) => s.trim().replace(/^(["'])(.*)\1$/, '$2');
const frontTitle = (md: string) => { const m = md.match(/^title:\s*(.+)$/m); return m ? stripQuotes(m[1]) : null; };
const yamlBlocks = (md: string) => [...md.matchAll(/```yaml\n([\s\S]*?)```/g)].map((m) => m[1].replace(/\r/g, ''));
const indentOf = (l: string) => l.match(/^ */)![0].length;

/** Where the comment at the end of a line starts (a # after whitespace outside quotes), or -1. */
function commentAt(t: string): number {
  let q: string | null = null;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '#' && (i === 0 || /\s/.test(t[i - 1]))) return i;
  }
  return -1;
}
export function stripComment(t: string): string { const i = commentAt(t); return i < 0 ? t : t.slice(0, i).trimEnd(); }
export const cleanValue = (v: string) => stripComment(v.trim()).trim();

/** One docs page (Markdown, title in the front matter): type, config keys with example values, allowed fields, nested block. */
export function parseServiceDoc(path: string, md: string): ServiceDoc {
  const slug = path.split('/').pop()!.replace(/\.md$/, '');
  const title = frontTitle(md) || slug;
  const allowedM = md.match(/Allowed fields[^:\n`]*:[*_]*\s*`(\[[^`]*\])`/i);
  let allowed: string[] | null = null;
  if (allowedM) {
    try { allowed = JSON.parse(allowedM[1]); } catch { allowed = [...allowedM[1].matchAll(/["']([^"']+)["']/g)].map((m) => m[1]); }
  }
  const block = yamlBlocks(md).find((b) => /^\s*widget:\s*$/m.test(b) && /^\s+type:/m.test(b));
  if (!block) return { slug, title, type: null, allowed, f: [], b: '', raw: '', opts: {} };
  const lines = block.split('\n');
  const wi = lines.findIndex((l) => /^\s*widget:\s*$/.test(l));
  const body = lines.slice(wi + 1);
  const first = body.find((l) => l.trim());
  const base = first ? indentOf(first) : 2;
  const rows: string[] = [];
  for (const l of body) { if (l.trim() && indentOf(l) < base) break; rows.push(l); }
  /* Top-level keys with their lines */
  const keys: Array<{ k: string; v: string; at: number }> = [];
  rows.forEach((l, i) => {
    if (!l.trim() || indentOf(l) !== base || /^\s*#/.test(l)) return;
    const m = l.match(/^\s*([^\s:#][^:]*?):\s*(.*)$/);
    if (m) keys.push({ k: m[1], v: cleanValue(m[2]), at: i });
  });
  let type: string | null = null;
  const f: Array<[string, string]> = [];
  const complex: string[][] = [];
  keys.forEach((e, n) => {
    const end = n + 1 < keys.length ? keys[n + 1].at : rows.length;
    const sub = rows.slice(e.at, end);
    const deeper = sub.slice(1).some((x) => x.trim() && !/^\s*#/.test(x) && indentOf(x) > base);
    if (e.k === 'type') { type = e.v; return; }
    const flat = e.v === '' ? walkOptions(sub, true)[0] : undefined;
    if (e.v !== '' && !deeper) f.push([e.k, e.v]); // simple value
    else if (flat?.list) f.push([e.k, flat.value]); // a list of simple values
    else complex.push(sub); // empty or nested: belongs in the block
  });
  /* only names without a value are options like any other, readOptions finds them */
  if (complex.every((sub) => sub.every((l, i) => !i || !l.trim() || /^\s*#/.test(l)))) complex.length = 0;
  /* Block: lines without comments and blank lines, shortened by the base indentation */
  const b = complex.flat().filter((l) => l.trim() && !/^\s*#/.test(l)).map((l) => stripComment(l.slice(Math.min(base, indentOf(l))))).join('\n').trimEnd();
  return { slug, title, type, allowed, f, b, raw: block.trimEnd(), opts: type ? readOptions(md, type) : {} };
}

/** One docs page of an info widget. Nested options become dotted keys (format.timeStyle). */
export function parseInfoDoc(path: string, md: string): InfoDoc | null {
  const slug = path.split('/').pop()!.replace(/\.md$/, '');
  const title = frontTitle(md) || slug;
  const head = /^- (\w+):\s*$/;
  const block = yamlBlocks(md).find((b) => b.split('\n').some((l) => head.test(l)));
  if (!block) return null;
  const lines = block.split('\n');
  const at = lines.findIndex((l) => head.test(l));
  const type = lines[at].match(head)![1];
  const next = lines.findIndex((l, i) => i > at && /^-\s/.test(l));
  const fields = walkOptions(lines.slice(at + 1, next < 0 ? undefined : next), true).filter((o) => !o.list && o.value).map((o): [string, string] => [o.key, o.value]);
  return { slug, title, type, fields, raw: block.trimEnd(), opts: readOptions(md, type, true) };
}

/* ---------------------- What the docs say about the values of an option ---------------------- */

const VALUE = /^[A-Za-z0-9_+-][\w.+-]*:?$/;
const BOOL = /^(true|false)$/;
const uniq = (a: string[]) => [...new Set(a)];

interface Found { key: string; value: string; comment: string; list: boolean }
/** Options in the lines of a widget. `nested`: options of options too, with dots. A list has the text of its values in brackets. */
function walkOptions(rows: string[], nested: boolean): Found[] {
  const out: Found[] = [];
  const stack: Array<{ k: string; ind: number; found: Found | null }> = [];
  for (const l of rows) {
    if (!l.trim() || /^\s*#/.test(l)) continue;
    const ind = indentOf(l);
    while (stack.length && stack[stack.length - 1].ind >= ind) stack.pop();
    const top = stack[stack.length - 1];
    if (/^\s*-(\s|$)/.test(l)) { // a list: only single values count, not options of entries
      if (top?.found && !/^\s*-\s+[\w-]+:(\s|$)/.test(l)) {
        const item = cleanValue(l.replace(/^\s*-\s*/, ''));
        top.found.value = top.found.list ? top.found.value.replace(/\]$/, `, ${item}]`) : `[${item}]`;
        top.found.list = true;
      }
      else if (top) top.found = null;
      continue;
    }
    const m = l.match(/^\s*([^\s:#][^:]*?):(?:\s+(.*)|\s*)$/);
    if (!m || (stack.length && !nested) || (top && !top.found)) continue;
    const rest = m[2] ?? '', c = commentAt(rest);
    const o: Found = { key: [...stack.map((s) => s.k), m[1]].join('.'), value: cleanValue(rest), comment: c < 0 ? '' : rest.slice(c + 1).trim(), list: false };
    if (/^\[.*\]$/.test(o.value)) o.list = true;
    out.push(o);
    if (!o.value) stack.push({ k: m[1], ind, found: o });
  }
  return out;
}

/** The values in a piece of text, if it is a plain list of them: `a`, `b` | "a", "b" or "c" | a, b or c */
function valueList(text: string): string[] {
  const s = text.replace(/ - .*$/, '').trim();
  const quoted = [...(s.match(/^[\s`["'\w.:<>+,-]*/)?.[0] ?? '').matchAll(/(["'`])([^"'`]+)\1/g)].map((m) => m[2]);
  const v = quoted.length > 1 ? quoted : s.replace(/[`[\]"']/g, '').replace(/\.$/, '').split(/\s*,\s*(?:and |or )?|\s+(?:and|or)\s+/);
  return v.length > 1 && v.every((x) => VALUE.test(x)) ? uniq(v) : [];
}

/** Values and default from the comment behind an example. Only plain wording counts: this also runs where nobody checks the result. */
export function readComment(comment: string, example: string): { v: string[]; d?: string } {
  const c = comment.replace(/^optional\s*[-,:]?\s*/i, '');
  const token = c.match(/\bdefaults?(?:\s+(?:to|is)|:)\s+["'`]?([\w.-]*\w)["'`]?(?=$|[,.)]|\s+-|\s+for\b)/i)?.[1] ?? c.match(/^(\w+) \(default\)/)?.[1];
  const d = token && token !== 'no' && (!/^\d+$/.test(example) || /^\d+$/.test(token)) ? token : undefined;
  let m: RegExpMatchArray | null;
  let v: string[] = [];
  if ((m = c.match(/(?:\b(?:allowed|possible|valid|supported) values:?|\bone of:?|\boptions:)\s+(.*)$/i))) v = valueList(m[1]);
  else if ((m = c.match(/^(\w+) \(default\) or (\w+)/))) v = [m[1], m[2]];
  else if ((m = c.match(/^or (\w+)(?:$| for v\d)/))) v = [example, m[1]];
  else if ((m = c.match(/^((?:["']?[\w-]+["']?, )+(?:or )?["']?[\w-]+["']?(?: or ["']?[\w-]+["']?)?)(?=$|, defaults?\b)/)) && / or /.test(m[1])) v = valueList(m[1]);
  if (v.length && d && !v.includes(d)) v.push(d);
  return { v, d };
}

/** Values the running text names for an option of this page. */
function readProse(md: string, keys: string[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (key: string | undefined, v: string[]) => { if (key && keys.includes(key) && v.length > 1) out.set(key, uniq([...(out.get(key) ?? []), ...v])); };
  const lines = md.replace(/```[\s\S]*?```/g, '').split('\n').map((l) => l.trim());
  lines.forEach((l, i) => {
    let m: RegExpMatchArray | null;
    if ((m = l.match(/^Allowed values for `([\w.]+)`:\s*(.+)$/i))) add(m[1], valueList(m[2]));
    else if ((m = l.match(/^`([\w.]+)` value\b.*\bcan be one of:\s*(.+)$/i))) add(m[1], valueList(m[2]));
    else if ((m = l.match(/^Valid ([a-z ]+?)s? are\s+(.+)$/i))) add(m[1].replace(/ /g, '_'), valueList(m[2]));
    else if ((m = l.match(/^The `?(\w+)`? field\b.*\bsupported \w+:$/i))) {
      const v: string[] = [];
      for (const x of lines.slice(i + 1)) { // `cpu`: explanation, one per line; <name> stands for something to fill in
        if (!x) continue;
        const e = x.match(/^(?:[-*] )?`([\w.]+:?)(?:<\w+>)?`:/);
        if (!e) break;
        v.push(e[1]);
      }
      add(m[1], v);
    }
  });
  return out;
}

const SECRET = /(key|password|token|secret|username)$/i;

/** Every option the page shows, with its kind and what it says about the values. For a service widget only its own options, not those nested in them. */
export function readOptions(md: string, type: string, info = false): Record<string, OptionInfo> {
  const found: Found[] = [];
  for (const b of yamlBlocks(md)) {
    const lines = b.split('\n');
    lines.forEach((l, i) => {
      const head = info ? new RegExp(`^- ${type}:\\s*$`) : /^\s*widget:\s*$/;
      if (!head.test(l)) return;
      const end = lines.findIndex((x, n) => n > i && !!x.trim() && indentOf(x) <= indentOf(l));
      const own = walkOptions(lines.slice(i + 1, end < 0 ? undefined : end), info);
      if (info || own.some((o) => o.key === 'type' && o.value === type)) found.push(...own);
    });
    /* pieces that show some options of an info widget without its name */
    if (info && !lines.some((l) => /^- /.test(l)) && /^(format|locale):/m.test(b)) found.push(...walkOptions(lines, true));
  }
  const keys = uniq(found.map((o) => o.key)).filter((k) => (info || (k !== 'type' && k !== 'fields')) && !k.startsWith('__'));
  const prose = readProse(md, keys);
  const out: Record<string, OptionInfo> = {};
  for (const key of keys) {
    const all = found.filter((o) => o.key === key);
    const shown = all.filter((o) => o.value && !/^\{/.test(o.value));
    const list = all.some((o) => o.list);
    if (!shown.length && !list) continue; // a branch of the tree or a block of its own
    const e = shown[0]?.value ?? '';
    const texts = all.map((o) => readComment(o.comment, o.value));
    const d = texts.find((x) => x.d)?.d;
    let v = SECRET.test(key) ? [] : uniq([...texts.flatMap((x) => x.v), ...(prose.get(key) ?? [])]);
    if (!v.length && /^(yes|no)$/.test(e)) v = ['yes', 'no'];
    const plain = shown.filter((o) => !o.list).map((o) => o.value);
    if (v.length === 1) v = [];
    let k: OptionInfo['k'] = 'text';
    if (list) k = 'multi';
    else if (key === 'version' && d) { k = 'free'; v = uniq([...v, ...plain, d]).sort((a, b) => Number(a) - Number(b)); if (v.length < 2) { k = 'text'; v = []; } }
    else if (v.length) k = v.some((x) => x.endsWith(':')) ? 'free' : 'list';
    else if (plain.length && plain.every((x) => BOOL.test(x)) && !all.some((o) => /\bor specify\b/.test(o.comment))) k = 'switch';
    if (list && !v.length && prose.get(key)) v = prose.get(key)!;
    out[key] = { k, ...(v.length ? { v } : {}), ...(v.length && d && v.includes(d) ? { d } : {}), ...(e ? { e } : {}) };
  }
  return out;
}

/** What the catalog has to say about options beyond its examples: own kinds, values, and options the template does not hold. */
export function catalogOptions(template: Array<[string, string]>, opts: Record<string, OptionInfo>): Record<string, OptionInfo> | undefined {
  const example = new Map(template);
  const out: Record<string, OptionInfo> = {};
  for (const [key, o] of Object.entries(opts)) {
    const ex = example.get(key);
    if (ex === undefined) out[key] = o;
    else if (o.v?.length || o.k !== (BOOL.test(ex) ? 'switch' : 'text')) { const { e: _e, ...rest } = o; out[key] = rest; }
  }
  return Object.keys(out).length ? out : undefined;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decodeEntities = (s: string) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e.toLowerCase()] ?? all);
const stripTags = (s: string) => s.replace(/<[^>]+>/g, '');

/**
 * A rendered docs page from gethomepage.dev, turned back into the Markdown shape parseServiceDoc reads:
 * title line, fenced yaml blocks, inline code in backticks. Returns null when the page has no article with a heading.
 */
export function docHtmlToMarkdown(html: string): string | null {
  const art = html.match(/<article[^>]*>([\s\S]*?)<\/article>/)?.[1];
  const h1 = art?.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1];
  if (!art || !h1) return null;
  const title = decodeEntities(stripTags(h1.replace(/<a[^>]*>[\s\S]*?<\/a>/g, ''))).trim(); // without the permalink mark
  const body = art
    .replace(/<svg[\s\S]*?<\/svg>/g, '')
    .replace(/<div class="language-yaml[^"]*">\s*<pre>([\s\S]*?)<\/pre>\s*<\/div>/g, (_all, code: string) => `\n\`\`\`yaml\n${stripTags(code).replace(/\n?$/, '\n')}\`\`\`\n`)
    .replace(/<code>([\s\S]*?)<\/code>/g, (_all, code: string) => `\`${stripTags(code)}\``);
  return `title: ${JSON.stringify(title)}\n${decodeEntities(stripTags(body))}`;
}

export interface CatalogChange {
  t: string; n: string; kind: 'new' | 'changed'; keys: string[]; fields: string[];
  /** New values of options known before */
  values: Array<[string, string[]]>;
  /** Options and allowed fields the docs no longer name. They stay in the catalog, for older versions of homepage */
  gone?: string[];
  /** An info widget; types of both sorts can have the same name */
  info?: true;
}
export interface CatalogDelta {
  /** New and changed entries, complete. Everything else stays as built in. */
  entries: CatalogEntry[];
  info: InfoWidgetEntry[];
  changes: CatalogChange[];
  /** Known widgets whose docs page names no allowed fields: they keep the built-in list. */
  noFields: number;
  /** Docs pages that describe a service widget */
  pages: number;
}

/** What the docs named for a widget when the catalog was built: [config keys, allowed fields or null, values per option]. */
export type DocsSaid = [string[], string[] | null, Record<string, string[]>];
export type DocsBase = Record<string, DocsSaid>;

export const docsSaid = (template: Array<[string, string]>, allowed: string[] | null, opts: Record<string, OptionInfo>): DocsSaid =>
  [uniq([...template.map(([k]) => k), ...Object.keys(opts)]), allowed, Object.fromEntries(Object.entries(opts).filter(([, o]) => o.v).map(([k, o]) => [k, o.v!]))];

/** Options and values of a docs page that neither the docs of back then nor the catalog know. A correction in the catalog stays: what was left out then is not new. */
function newOptions(template: Array<[string, string]>, o: Record<string, OptionInfo> | undefined, opts: Record<string, OptionInfo>, was: DocsSaid) {
  const known = new Set([...was[0], ...template.map(([k]) => k), ...Object.keys(o ?? {})]);
  const out = { ...o };
  const keys: string[] = [];
  const values: CatalogChange['values'] = [];
  const found = catalogOptions(template, opts) ?? {};
  for (const [key, d] of Object.entries(opts)) {
    if (!known.has(key)) { keys.push(key); out[key] = found[key]; continue; }
    const cur = o && Object.hasOwn(o, key) ? o[key] : undefined;
    const before = new Set([...(Object.hasOwn(was[2], key) ? was[2][key] : []), ...(cur?.v ?? [])]);
    const more = (d.v ?? []).filter((x) => !before.has(x));
    if (!more.length) continue;
    values.push([key, more]);
    out[key] = cur ? { ...cur, k: cur.k === 'text' ? d.k : cur.k, v: [...(cur.v ?? []), ...more] } : found[key];
  }
  return { o: out, keys, values };
}

/** A type can exist as a service and as an info widget */
export const changeId = (c: Pick<CatalogChange, 't' | 'info'>): string => (c.info ? `info:${c.t}` : c.t);
const goneOf = (was: DocsSaid, now: DocsSaid): { gone?: string[] } => {
  const gone = [...was[0].filter((k) => !now[0].includes(k)), ...(now[1] ? (was[1] ?? []).filter((k) => !now[1]!.includes(k)) : [])];
  return gone.length ? { gone } : {};
};

/**
 * What the docs add to the built-in catalog, compared with what they said when the catalog was built (docsBase).
 * Docs and built-in catalog differ in places; only what is
 * new in the docs since then counts. Only adds: new widgets, new options and values, new allowed fields.
 */
export function mergeDocs(base: CatalogEntry[], docs: ServiceDoc[], docsBase: DocsBase, baseInfo: InfoWidgetEntry[] = [], infoDocs: InfoDoc[] = [], infoBase: DocsBase = {}): CatalogDelta {
  const byType = new Map(base.map((w) => [w.t, w]));
  const entries: CatalogEntry[] = [];
  const info: InfoWidgetEntry[] = [];
  const changes: CatalogChange[] = [];
  const seen = new Set<string>();
  let noFields = 0;
  let pages = 0;
  for (const d of docs) {
    if (!d.type || seen.has(d.type)) continue;
    seen.add(d.type);
    pages++;
    const cur = byType.get(d.type);
    const was = Object.hasOwn(docsBase, d.type) ? docsBase[d.type] : undefined;
    if (!cur) {
      if (was) continue; // known to the docs back then and left out of the catalog on purpose
      const e: CatalogEntry = { s: d.slug, t: d.type, n: d.title, f: d.f };
      if (d.allowed?.length) e.a = d.allowed;
      if (d.b) e.b = d.b;
      const o = catalogOptions(d.f, d.opts);
      if (o) e.o = o;
      entries.push(e);
      changes.push({ t: e.t, n: e.n, kind: 'new', keys: d.f.map(([k]) => k), fields: d.allowed ?? [], values: [] });
      continue;
    }
    if (!d.allowed) noFields++;
    if (!was) continue;
    const have = new Set([...was[0], ...cur.f.map(([k]) => k), ...Object.keys(cur.o ?? {})]);
    const newKeys = d.f.filter(([k]) => !have.has(k));
    const f = [...cur.f, ...newKeys];
    const more = newOptions(cur.f, cur.o, d.opts, was);
    for (const [k] of newKeys) if (Object.hasOwn(more.o, k)) { const spec = catalogOptions(f, { [k]: more.o[k] }); if (spec) more.o[k] = spec[k]; else delete more.o[k]; } // the example is in the template now
    const keys = uniq([...newKeys.map(([k]) => k), ...more.keys]);
    const haveFields = new Set([...(was[1] ?? []), ...(cur.a ?? [])]);
    const newFields = (d.allowed ?? []).filter((a) => !haveFields.has(a));
    if (!keys.length && !newFields.length && !more.values.length) continue;
    const e: CatalogEntry = { ...cur, f };
    if (newFields.length) e.a = [...(cur.a ?? []), ...newFields];
    if (Object.keys(more.o).length) e.o = more.o;
    entries.push(e);
    changes.push({ t: cur.t, n: cur.n, kind: 'changed', keys, fields: newFields, values: more.values, ...goneOf(was, docsSaid(d.f, d.allowed, d.opts)) });
  }
  for (const d of infoDocs) {
    const cur = baseInfo.find((w) => w.type === d.type);
    const was = Object.hasOwn(infoBase, d.type) ? infoBase[d.type] : undefined;
    if (!cur) {
      if (was) continue;
      const o = catalogOptions(d.fields, d.opts);
      info.push({ type: d.type, label: d.title, doc: d.slug, verified: false, fields: d.fields, ...(o ? { o } : {}) });
      changes.push({ t: d.type, n: d.title, kind: 'new', keys: Object.keys(d.opts), fields: [], values: [], info: true });
      continue;
    }
    if (!was) continue;
    const more = newOptions(cur.fields, cur.o, d.opts, was);
    if (!more.keys.length && !more.values.length) continue;
    info.push({ ...cur, o: more.o });
    changes.push({ t: cur.type, n: cur.label, kind: 'changed', keys: more.keys, fields: [], values: more.values, info: true, ...goneOf(was, docsSaid(d.fields, null, d.opts)) });
  }
  return { entries, info, changes, noFields, pages };
}

const num = (ref: string | null | undefined) => (ref ?? '').replace(/^v/, '').split(/[.-]/).map((p) => parseInt(p, 10) || 0);
/** true when version a is newer than b (v2.10.0 against v2.6.0) */
export function newerThan(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = num(a), y = num(b);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}
