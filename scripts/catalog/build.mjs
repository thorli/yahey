// Reads docs and source code of homepage, compares them with the current catalog and produces the report.
import vm from 'node:vm';

/* ---------------------------------------------------------------- Hilfen */

// The docs parser lives in the core package, because the editor uses it too. Node loads the TypeScript file directly.
import { catalogOptions, parseInfoDoc, parseServiceDoc } from '../../packages/core/src/catalog-docs.ts';

/** General entry boundary: path -> text, only files with a matching pattern. */
const select = (files, re) => Object.entries(files).filter(([p]) => re.test(p));

/* ------------------------------------------------------------- Quellcode */

function parseSource(files) {
  const wjs = files['src/widgets/widgets.js'] || '';
  const dirOfIdent = {};
  for (const m of wjs.matchAll(/import\s+(\w+)\s+from\s+"\.\/([^/"]+)\/widget"/g)) dirOfIdent[m[1]] = m[2];
  const objM = wjs.match(/const widgets = \{([\s\S]*?)\n\};/);
  if (!objM) throw new Error('src/widgets/widgets.js sieht anders aus als erwartet (const widgets fehlt). parseSource anpassen, sonst gelten Widgets als entfernt.');
  const types = {};
  for (const m of objM[1].matchAll(/^\s*(?:"([^"]+)"|([A-Za-z0-9_]+))\s*(?::\s*([A-Za-z0-9_]+))?\s*,/gm)) {
    const t = m[1] || m[2];
    types[t] = dirOfIdent[m[3] || t] || t;
  }
  const alias = {};
  const cont = files['src/components/services/widget/container.jsx'] || '';
  const am = cont.match(/ALIASED_WIDGETS\s*=\s*\{([\s\S]*?)\}/);
  if (am) for (const m of am[1].matchAll(/(\w+):\s*"(\w+)"/g)) alias[m[1]] = m[2];

  const compOf = (dir) => files[`src/widgets/${dir}/component.jsx`];
  const fieldsOf = (dir, type) => {
    const s = compOf(dir);
    if (s == null) return { file: null, fields: [], dynamic: false };
    const out = [];
    const seen = new Set();
    const add = (full) => {
      const [pre, ...rest] = full.split('.');
      const name = pre === dir || pre === type ? rest.join('.') : full;
      if (!seen.has(name)) { seen.add(name); out.push(name); }
    };
    /* homepage compares per <Block> first "field", otherwise "label" */
    const chunks = s.split('<Block');
    for (const ch of chunks.slice(1)) {
      const props = ch.split('/>')[0];
      const fm = props.match(/\bfield=["']([\w-]+(?:\.[\w-]+)+)["']/);
      const lm = props.match(/\blabel=["']([\w-]+(?:\.[\w-]+)+)["']/);
      if (fm || lm) add((fm || lm)[1]);
    }
    /* Blocks generated from lists: { label: "x.y" } or { field: "x.y" } */
    for (const m of s.matchAll(/\b(?:label|field):\s*["']([\w-]+(?:\.[\w-]+)+)["']/g)) add(m[1]);
    const dynamic = /\b(?:label|field)=\{/.test(s);
    return { file: `src/widgets/${dir}/component.jsx`, fields: out, dynamic };
  };
  const bySvc = {};
  for (const [t, dir] of Object.entries(types)) bySvc[t] = { dir, ...fieldsOf(dir, t) };

  const info = {}; // type -> folder
  const wsrc = files['src/components/widgets/widget.jsx'] || '';
  const wm = wsrc.match(/const widgetMappings = \{([\s\S]*?)\n\};/);
  if (!wm) throw new Error('src/components/widgets/widget.jsx sieht anders aus als erwartet (const widgetMappings fehlt). parseSource anpassen.');
  for (const m of wm[1].matchAll(/^\s*([A-Za-z0-9_]+):(?:[^\n]*components\/widgets\/([^/"]+)\/)?/gm)) info[m[1]] = m[2] || m[1];
  return { types: bySvc, alias, info };
}

/** What the source of one widget says about its options: the names it reads, the values it compares them with or looks them up by, defaults. */
export function sourceOptions(texts) {
  const reads = new Set(), values = {}, defaults = {};
  const add = (k, v) => { (values[k] ??= new Set()).add(v); };
  for (const s of texts) {
    const names = {}; // local name -> option
    for (const m of s.matchAll(/\b(?:widget|options)\??\.([A-Za-z_]\w*)/g)) reads.add(m[1]);
    for (const m of s.matchAll(/const \{([^{}]*)\}\s*=\s*(?:service\??\.)?(?:widget|options)\b/g)) for (const part of m[1].split(',')) {
      const p = part.trim().match(/^(\w+)(?:\s*:\s*(\w+))?(?:\s*=\s*["']([\w.-]+)["'])?/);
      if (!p) continue;
      reads.add(p[1]); names[p[2] || p[1]] = p[1];
      if (p[3]) defaults[p[1]] = p[3];
    }
    const optionOf = (x) => x.match(/^(?:service\??\.)?(?:widget|options)\??\.(\w+)$/)?.[1] ?? (Object.hasOwn(names, x) ? names[x] : null);
    for (const m of s.matchAll(/([\w?.]+)\s*[!=]==\s*["']([\w.-]+)["']/g)) { const k = optionOf(m[1]); if (k) add(k, m[2]); }
    /* sizes[text_size || "lg"]: the keys of the object are the values */
    for (const m of s.matchAll(/\b(\w+)\[([\w?.]+)(?:\s*(?:\|\||\?\?)\s*["']([\w.-]+)["'])?\]/g)) {
      const k = optionOf(m[2]);
      const obj = k && s.match(new RegExp(`const ${m[1]} = \\{\\n([\\s\\S]*?)\\n\\};`))?.[1];
      if (!obj) continue;
      for (const e of obj.matchAll(/^ {2}(?:"([^"]+)"|([\w]+)):/gm)) add(k, e[1] || e[2]);
      if (m[3]) defaults[k] = m[3];
    }
  }
  return { reads, values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, [...v]])), defaults };
}

/* ------------------------------------------------- aktueller Katalog (lokal) */

function readCurrent(ts) {
  const grab = (name) => {
    const m = ts.match(new RegExp(`export const ${name}(?:: [A-Za-z]+\\[\\])? = (\\[[\\s\\S]*?\\n\\]);`));
    if (!m) throw new Error(`${name} nicht in catalog.ts gefunden`);
    return vm.runInNewContext('(' + m[1] + ')', {}, { timeout: 2000 }); // eigene, lokale Datei
  };
  return { widgets: grab('WIDGET_CATALOG'), info: grab('INFO_WIDGETS') };
}

/* ------------------------------------------------------------ Vorschlag */

const orderLike = (list, ref) => {
  if (!ref) return list.slice();
  const idx = (x) => { const i = ref.indexOf(x); return i < 0 ? 1e6 : i; };
  return list.map((x, i) => [x, i]).sort((a, b) => idx(a[0]) - idx(b[0]) || a[1] - b[1]).map((x) => x[0]);
};
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function proposeService(t, cur, doc, src, aliasOf, targetDoc) {
  const d = aliasOf ? targetDoc : doc;
  const e = { s: aliasOf ? t : (d?.slug ?? cur?.s ?? t), t };
  if (aliasOf) e.d = targetDoc?.slug ?? cur?.d ?? aliasOf; else if (cur?.d) e.d = cur.d;
  e.n = aliasOf ? `${targetDoc?.title ?? cur?.n ?? aliasOf} (Alias ${t})` : (d?.title ?? cur?.n ?? t);
  e.f = d ? d.f : (cur?.f ?? []);
  const refA = d?.allowed ?? cur?.a;
  /* labels built at runtime are not in the text of the source: then the docs know more */
  const found = src?.dynamic ? [...new Set([...src.fields, ...(d?.allowed ?? [])])] : src?.fields;
  const a = src && src.fields.length ? orderLike(found, refA) : (d?.allowed ?? cur?.a);
  if (a && a.length) e.a = a;
  const b = d ? d.b : cur?.b;
  if (b) e.b = b;
  return e;
}

/** Proposal per option from docs (D), source (Q) and linked references (R), with the letters per value. */
function proposeOptions(kind, type, docOpts, src, refs, passed) {
  const out = {};
  const flags = [];
  const prefix = `${kind}/${type}/`;
  const refKeys = Object.keys(refs).filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));
  for (const key of new Set([...Object.keys(docOpts || {}), ...(docOpts ? refKeys : [])])) {
    const doc = docOpts && Object.hasOwn(docOpts, key) ? docOpts[key] : null;
    const p = doc ? { ...doc } : { k: 'text' };
    const from = {};
    const note = (vals, letter) => { for (const v of vals || []) from[v] = (from[v] || '') + letter; };
    note(doc?.v, 'D');
    const q = src?.values && Object.hasOwn(src.values, key) ? src.values[key].filter((v) => !/^(true|false)$/.test(v)) : [];
    const ref = refs[prefix + key];
    note(q, 'Q'); note(ref?.v, 'R');
    if (ref && !doc?.v) { p.k = 'list'; p.v = ref.v; }
    if (doc?.v) {
      const only = q.filter((v) => !doc.v.some((d) => d === v || (d.endsWith(':') && (v === d.slice(0, -1) || v.startsWith(d)))));
      if (only.length) { p.v = [...doc.v, ...only]; flags.push({ k: 'option-values', key, only }); }
    }
    const d = src?.defaults && Object.hasOwn(src.defaults, key) ? src.defaults[key] : null;
    if (d && !p.d && p.v?.includes(d)) p.d = d;
    out[key] = { p, doc, from, ref: ref?.label ?? null };
    if (doc && src?.reads.size && !key.includes('.') && !src.reads.has(key)) {
      const other = [...src.reads].find((r) => r.toLowerCase() === key.toLowerCase());
      if (other) { out[key].name = other; flags.push({ k: 'option-name', key, other, dead: !!passed && !passed(other) }); }
    }
  }
  return { opts: out, flags };
}
export const plainSpec = (o) => (o ? { k: o.k, ...(o.v ? { v: o.v } : {}), ...(o.d ? { d: o.d } : {}) } : null);

/** Options for the catalog: the proposal with the corrections from options.json laid over it. Also runs in the page. */
export function resultOptions(template, opts, fixes) {
  const all = {};
  Object.keys(opts).forEach((k) => { all[k] = opts[k].p; });
  Object.keys(fixes || {}).forEach((k) => { if (fixes[k].o) all[k] = fixes[k].o; else delete all[k]; });
  return catalogOptions(template, all);
}
/** Example values without the options a correction leaves out. */
const keptFields = (fields, fixes) => fields.filter(([k]) => fixes?.[k]?.o !== null);
/** Corrections the docs have caught up with, or changed under. */
function fixFlags(opts, fixes, flags) {
  return Object.entries(fixes || {}).flatMap(([key, f]) => {
    const now = plainSpec(opts[key]?.doc);
    if (f.o && opts[key] && !flags.some((x) => x.key === key) && same(plainSpec(f.o), plainSpec(opts[key].p))) return [{ k: 'option-done', key }];
    return same(f.was ?? null, now) ? [] : [{ k: 'option-drift', key, was: f.was ?? null, now }];
  });
}

/* --------------------------------------------------------------- Bericht */

/* names = scripts/catalog/names.json: display names that win over the docs title. docTitle is the docs title at the time of the decision, a different title now is reported. */
/* options = scripts/catalog/options.json: corrections per option, { o: the option or null to leave it out, was: what the docs said then }. */
export function buildReport({ files, currentTs, meta, names = {}, options = {}, refs = {} }) {
  const cur = readCurrent(currentTs);
  const curByT = {}; for (const w of cur.widgets) curByT[w.t] = w;
  const src = parseSource(files);
  /* homepage hands a service widget only the options this file names */
  const helper = files['src/utils/config/service-helpers.js'];
  const passed = helper && ((name) => new RegExp(`\\bwidget\\.${name}\\b`).test(helper));
  const sourceOf = (dir) => { const texts = select(files, new RegExp(`^${dir}/[^/]+\\.jsx?$`)).map(([, s]) => s); return texts.length ? sourceOptions(texts) : null; };

  const docs = {}; // type -> doc
  for (const [p, md] of select(files, /^docs\/widgets\/services\/[^/]+\.md$/)) {
    const d = parseServiceDoc(p, md);
    if (d.type && !docs[d.type]) docs[d.type] = d;
  }
  const types = new Set([...Object.keys(docs), ...Object.keys(src.types), ...Object.keys(curByT)]);

  const widgets = [];
  for (const t of [...types].sort()) {
    const c = curByT[t] || null;
    const aliasOf = src.alias[t] || null;
    const doc = docs[t] || null;
    const targetDoc = aliasOf ? docs[aliasOf] || null : null;
    let s = src.types[t] || null;
    if (aliasOf && (!s || !s.fields.length) && src.types[aliasOf]) s = { ...src.types[aliasOf], viaAlias: aliasOf };
    const inDocs = !!(doc || targetDoc), inSrc = !!src.types[t] || !!aliasOf;
    const proposal = proposeService(t, c, doc, s, aliasOf, targetDoc);
    const dd = aliasOf ? targetDoc : doc;
    const fixes = options.service?.[t];
    proposal.f = keptFields(proposal.f, fixes);
    const po = proposeOptions('service', aliasOf || t, dd?.opts, sourceOf(`src/widgets/${s ? s.dir : aliasOf || t}`), refs, passed);
    const o = dd ? resultOptions(proposal.f, po.opts, fixes) : c?.o;
    if (o) proposal.o = o;
    const flags = [...po.flags.filter((f) => !fixes?.[f.key]), ...fixFlags(po.opts, fixes, po.flags)];
    if (c?.a && proposal.a && same([...c.a].sort(), [...proposal.a].sort())) proposal.a = c.a; // the order alone is no change
    const ov = names.service?.[t];
    if (ov) {
      proposal.n = ov.name;
      flags.push({ k: 'name-override', name: ov.name, docTitle: dd?.title ?? null });
      if ((dd?.title ?? null) !== (ov.docTitle ?? null)) flags.push({ k: 'name-drift', name: ov.name, was: ov.docTitle ?? null, now: dd?.title ?? null });
    }
    if (dd?.allowed && s?.fields.length) {
      const onlyDoc = dd.allowed.filter((x) => !s.fields.includes(x));
      const onlySrc = s.fields.filter((x) => !dd.allowed.includes(x));
      if (onlyDoc.length || onlySrc.length) flags.push({ k: 'fields-differ', onlyDoc, onlySrc });
    }
    if (dd && !dd.allowed && s?.fields.length) flags.push({ k: 'doc-no-list' });
    if (s?.dynamic) flags.push({ k: 'dynamic' });
    if (s && !s.fields.length) flags.push({ k: 'src-no-fields' });
    if (inSrc && !inDocs) flags.push({ k: 'no-doc' });
    if (inDocs && !inSrc) flags.push({ k: 'no-source' });
    if (c && !same(c.f.map((x) => x[0]), proposal.f.map((x) => x[0]))) flags.push({ k: 'keys-differ' });
    const changes = [];
    for (const k of ['s', 'n', 'd', 'f', 'a', 'b', 'o']) if (c && !same(c[k], proposal[k])) changes.push(k);
    let status = 'same';
    if (!c) status = 'new';
    else if (!inDocs && !inSrc) status = 'removed';
    else if (changes.length) status = 'changed';
    widgets.push({
      t, status, flags, changes, aliasOf, cur: c, opts: po.opts,
      doc: dd ? { slug: dd.slug, title: dd.title, f: dd.f, b: dd.b, allowed: dd.allowed, raw: dd.raw, opts: dd.opts } : null,
      src: s ? { dir: s.dir, file: s.file, fields: s.fields, dynamic: s.dynamic, viaAlias: s.viaAlias || null } : null,
      proposal: { include: status !== 'removed', entry: proposal },
    });
  }

  /* Info-Widgets */
  const curInfo = {}; for (const w of cur.info) curInfo[w.type] = w;
  const infoDocs = {};
  for (const [p, md] of select(files, /^docs\/widgets\/info\/[^/]+\.md$/)) { const d = parseInfoDoc(p, md); if (d && !infoDocs[d.type]) infoDocs[d.type] = d; }
  const infoTypes = new Set([...Object.keys(infoDocs), ...Object.keys(src.info), ...Object.keys(curInfo)]);
  const info = [];
  for (const t of [...infoTypes].sort()) {
    const c = curInfo[t] || null, d = infoDocs[t] || null;
    const inSrc = !!src.info[t];
    const entry = { type: t, label: d?.title ?? c?.label ?? t, doc: d?.slug ?? c?.doc ?? t, verified: c ? c.verified : false, fields: d ? d.fields : (c?.fields ?? []) };
    const fixes = options.info?.[t];
    entry.fields = keptFields(entry.fields, fixes);
    /* the docs reader skips nested lists such as mappings: with a correction, the field of the current catalog stays */
    entry.fields.push(...(c?.fields ?? []).filter(([k]) => fixes?.[k]?.o && !entry.fields.some(([x]) => x === k)));
    const po = proposeOptions('info', t, d?.opts, inSrc ? sourceOf(`src/components/widgets/${src.info[t]}`) : null, refs);
    const o = d ? resultOptions(entry.fields, po.opts, fixes) : c?.o;
    if (o) entry.o = o;
    const ov = names.info?.[t];
    if (ov) entry.label = ov.name;
    const changes = [];
    for (const k of ['label', 'doc', 'fields', 'o']) if (c && !same(c[k], entry[k])) changes.push(k);
    const flags = [...po.flags.filter((f) => !fixes?.[f.key]), ...fixFlags(po.opts, fixes, po.flags)];
    if (ov) {
      flags.push({ k: 'name-override', name: ov.name, docTitle: d?.title ?? null });
      if ((d?.title ?? null) !== (ov.docTitle ?? null)) flags.push({ k: 'name-drift', name: ov.name, was: ov.docTitle ?? null, now: d?.title ?? null });
    }
    if (inSrc && !d) flags.push({ k: 'no-doc' });
    if (d && !inSrc) flags.push({ k: 'no-source' });
    let status = 'same';
    if (!c) status = 'new'; else if (!d && !inSrc) status = 'removed'; else if (changes.length) status = 'changed';
    info.push({ t, status, flags, changes, cur: c, opts: po.opts, doc: d ? { slug: d.slug, title: d.title, fields: d.fields, raw: d.raw, opts: d.opts } : null, inSource: inSrc, proposal: { include: status !== 'removed', entry } });
  }

  const count = (arr) => arr.reduce((a, w) => ((a[w.status] = (a[w.status] || 0) + 1), a), {});
  return { meta: { ...meta, generated: new Date().toISOString() }, names: { service: names.service || {}, info: names.info || {} }, options: { service: options.service || {}, info: options.info || {} }, widgets, info, counts: { widgets: count(widgets), info: count(info) } };
}
