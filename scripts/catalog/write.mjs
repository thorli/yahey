// Writes the chosen entries back to packages/core/src/catalog.ts (only the two lists and the stamp).
const js = (s) => JSON.stringify(s);
const pairs = (f) => '[' + (f || []).map(([k, v]) => `[${js(k)},${js(v)}]`).join(',') + ']';
const opts = (o) => (o && Object.keys(o).length ? `, o:${js(o)}` : '');
const list = (a) => '[' + a.map(js).join(', ') + ']';

function serviceLine(w) {
  const parts = [`s:${js(w.s)}`];
  if (w.d) parts.push(`d:${js(w.d)}`);
  parts.push(`t:${js(w.t)}`, `n:${js(w.n)}`, `f:${pairs(w.f)}`);
  if (w.a && w.a.length) parts.push(`a:${list(w.a)}`);
  if (w.b) parts.push(`b:${js(w.b)}`);
  return `  {${parts.join(', ')}${opts(w.o)}},`;
}
function infoLine(w) {
  return `  { type: ${js(w.type)}, label: ${js(w.label)}, doc: ${js(w.doc)}, verified: ${w.verified ? 'true' : 'false'}, fields: ${pairs(w.fields)}${opts(w.o)} },`;
}

function validate(dec) {
  const errs = [];
  const seen = new Set();
  for (const w of dec.widgets || []) {
    if (!w.t || !w.s || !w.n) errs.push(`Widget ohne Typ, Seite oder Namen: ${JSON.stringify(w).slice(0, 80)}`);
    if (seen.has(w.t)) errs.push(`Typ doppelt: ${w.t}`);
    seen.add(w.t);
    if (!Array.isArray(w.f)) errs.push(`${w.t}: Felder fehlen`);
  }
  const seenI = new Set();
  for (const w of dec.info || []) { if (!w.type) errs.push('Info-Widget ohne Typ'); if (seenI.has(w.type)) errs.push(`Info-Typ doppelt: ${w.type}`); seenI.add(w.type); }
  const KINDS = ['text', 'switch', 'list', 'free', 'multi'];
  for (const w of [...(dec.widgets || []), ...(dec.info || [])]) for (const [k, o] of Object.entries(w.o || {})) {
    if (!KINDS.includes(o?.k)) errs.push(`${w.t || w.type}, ${k}: unbekannte Art ${o?.k}`);
    if (o?.k === 'list' && !o.v?.length) errs.push(`${w.t || w.type}, ${k}: feste Liste ohne Werte`);
    if (o?.v && (!Array.isArray(o.v) || o.v.some((x) => typeof x !== 'string' || !x))) errs.push(`${w.t || w.type}, ${k}: Werte sind kein Text`);
  }
  if (!dec.widgets?.length) errs.push('Keine Service-Widgets ausgewählt.');
  return errs;
}

export function applyToCatalog(ts, dec) {
  const errs = validate(dec);
  if (errs.length) throw new Error(errs.join('\n'));
  const nl = ts.includes('\r\n') ? '\r\n' : '\n';
  const join = (lines) => lines.join(nl);
  const m = dec.meta || {};
  const stamp = `Stand: homepage ${m.name || m.ref || '?'}${m.sha ? ` (${String(m.sha).slice(0, 7)})` : ''}, ${String(m.date || '').slice(0, 10)}. Erzeugt am ${new Date().toISOString().slice(0, 10)}.`;

  const svc = [...dec.widgets].sort((a, b) => a.s.localeCompare(b.s) || a.t.localeCompare(b.t));
  const inf = [...(dec.info || [])].sort((a, b) => a.type.localeCompare(b.type));

  const head = join([
    '/* Catalog of all service widgets.',
    `   ${stamp}`,
    '   s = docs page, d = docs page of the target for aliases, t = type value, n = display name, f = fields,',
    '   a = allowed fields values, b = nested block, o = kinds and values of options. */',
  ]);
  const metaLine = `export const CATALOG_META = ${JSON.stringify({ ref: m.name || m.ref || null, sha: m.sha || null, date: String(m.date || '').slice(0, 10) || null })};`;
  const widgetBlock = join([head, metaLine, 'export const WIDGET_CATALOG: CatalogEntry[] = [', ...svc.map(serviceLine), '];']);
  const infoBlock = join(['/* Info widgets, generated from docs/widgets/info/*.md and src/components/widgets/widget.jsx */', 'export const INFO_WIDGETS: InfoWidgetEntry[] = [', ...inf.map(infoLine), '];']);

  const reW = /\/\* Catalog of all service widgets[\s\S]*?\*\/\r?\n(?:export const CATALOG_META = [^\r\n]*\r?\n)?export const WIDGET_CATALOG(?:: CatalogEntry\[\])? = \[[\s\S]*?\r?\n\];/;
  const reI = /\/\* Info widgets[^\r\n]*\*\/\r?\nexport const INFO_WIDGETS(?:: InfoWidgetEntry\[\])? = \[[\s\S]*?\r?\n\];/;
  if (!reW.test(ts)) throw new Error('Block WIDGET_CATALOG in catalog.ts nicht gefunden');
  if (!reI.test(ts)) throw new Error('Block INFO_WIDGETS in catalog.ts nicht gefunden');
  return ts.replace(reW, () => widgetBlock).replace(reI, () => infoBlock);
}

/** Result of the selection from the report: only accepted entries. */
export function decisionsFromProposal(report) {
  return {
    meta: report.meta,
    widgets: report.widgets.filter((w) => w.proposal.include).map((w) => w.proposal.entry),
    info: report.info.filter((w) => w.proposal.include).map((w) => w.proposal.entry),
  };
}
