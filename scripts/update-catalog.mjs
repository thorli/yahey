#!/usr/bin/env node
// Updates the widget catalog (packages/core/src/catalog.ts) based on docs and source code of homepage.
//
//   node scripts/update-catalog.mjs                 start the comparison UI (default, newest release)
//   node scripts/update-catalog.mjs --ref v2.5.0    use a specific tag or branch (main, dev)
//   node scripts/update-catalog.mjs --auto          accept the suggestion without the UI
//   node scripts/update-catalog.mjs --report        only print a summary, write nothing
//   node scripts/update-catalog.mjs apply file.json   accept a saved selection from the UI
//   Options: --port 8099, --offline (cache only), --out folder (store report as HTML/JSON),
//             --catalog file (read and write another file instead of packages/core/src/catalog.ts, e.g. for testing)
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolveRef, loadFiles } from './catalog/fetch.mjs';
import { buildReport } from './catalog/build.mjs';
import { applyToCatalog, decisionsFromProposal } from './catalog/write.mjs';
import { renderPage } from './catalog/page.mjs';
import { loadRefs } from './catalog/refs.mjs';
import { docsSaid } from '../packages/core/src/catalog-docs.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const catalogFile = path.resolve(opt('--catalog', path.join(root, 'packages/core/src/catalog.ts')));
const cacheRoot = path.join(root, '.cache/homepage');

const cmd = args[0] && !args[0].startsWith('--') ? args[0] : 'serve';
const log = (...a) => console.log(...a);

/** Names from names.json whose docs title changed since the decision */
function nameDrift(rep) {
  return [...rep.widgets.map((w) => ['Service', w]), ...rep.info.map((w) => ['Info', w])].flatMap(([kind, w]) => w.flags.filter((f) => f.k === 'name-drift')
    .map((f) => `  ${kind}-Widget ${w.t}: Doku nennt jetzt "${f.now ?? '-'}" (vorher "${f.was ?? '-'}"), festgelegt bleibt "${f.name}"`));
}

function summary(rep) {
  const c = rep.counts;
  const line = (k, x) => `  ${k}: ${Object.entries(x).map(([s, n]) => `${n} ${{ same: 'gleich', changed: 'geändert', new: 'neu', removed: 'nur im alten Katalog' }[s] || s}`).join(', ')}`;
  return [`Stand: homepage ${rep.meta.name} (${rep.meta.sha.slice(0, 7)}, ${rep.meta.date.slice(0, 10)})`, line('Service-Widgets', c.widgets), line('Info-Widgets', c.info), ...(nameDrift(rep).length ? ['Anzeigenamen mit geänderter Doku (names.json prüfen):', ...nameDrift(rep)] : [])].join('\n');
}

async function makeReport() {
  const offline = flag('--offline');
  const info = await resolveRef(opt('--ref', 'latest'), cacheRoot, offline);
  log(`Stand ${info.name} (${info.kind}, ${info.sha.slice(0, 7)})`);
  const files = await loadFiles(info, cacheRoot, offline, log);
  const currentTs = fs.readFileSync(catalogFile, 'utf8');
  const refs = await loadRefs(cacheRoot, offline, log);
  return buildReport({ files, currentTs, meta: info, names: readNames(), options: readOptionFixes(), refs });
}

const namesFile = path.join(root, 'scripts/catalog/names.json');
const readNames = () => (fs.existsSync(namesFile) ? JSON.parse(fs.readFileSync(namesFile, 'utf8')) : {});

/** Keeps only well-formed entries, sorted, so the file stays small and diffable */
function cleanNames(names) {
  const out = {};
  for (const kind of ['service', 'info']) {
    out[kind] = {};
    for (const t of Object.keys(names?.[kind] || {}).sort()) {
      const e = names[kind][t];
      if (e && typeof e.name === 'string' && e.name.trim()) out[kind][t] = { name: e.name.trim(), docTitle: e.docTitle ?? null };
    }
  }
  return out;
}

const optionsFile = path.join(root, 'scripts/catalog/options.json');
const readOptionFixes = () => (fs.existsSync(optionsFile) ? JSON.parse(fs.readFileSync(optionsFile, 'utf8')) : {});
/** Corrections of options, sorted, only the known properties */
function cleanOptions(options) {
  const spec = (o) => (o ? { k: o.k, ...(o.v?.length ? { v: o.v } : {}), ...(o.d ? { d: o.d } : {}), ...(o.e ? { e: o.e } : {}) } : null);
  const sorted = (x, f) => Object.fromEntries(Object.keys(x || {}).sort().map((k) => [k, f(x[k])]));
  return Object.fromEntries(['service', 'info'].map((kind) => {
    const all = sorted(options?.[kind], (w) => sorted(w, (c) => ({ o: spec(c.o), was: spec(c.was) })));
    return [kind, Object.fromEntries(Object.entries(all).filter(([, w]) => Object.keys(w).length))];
  }));
}

/* What the docs said per widget type at this state: [config keys, allowed fields or null, values per option]. The editor compares
   the docs on gethomepage.dev with this later, so only real changes count as new. */
const docsBaseFile = path.join(path.dirname(catalogFile), 'catalog-docs-base.ts');
function writeDocsBase(rep) {
  const rows = (list) => list.filter((w) => w.doc).sort((a, b) => a.t.localeCompare(b.t))
    .map((w) => `  ${JSON.stringify(w.t)}: ${JSON.stringify(docsSaid(w.doc.f ?? w.doc.fields, w.doc.allowed ?? null, w.doc.opts))},`);
  fs.writeFileSync(docsBaseFile, [
    `/* Generated from the homepage docs at ${rep.meta.name}. Do not edit.`,
    '   Per widget type: the options, the allowed fields and the values of options the docs named when the catalog was built. */',
    "import type { DocsBase } from './catalog-docs';", '',
    'export const DOCS_BASE: DocsBase = {', ...rows(rep.widgets), '};', '',
    'export const DOCS_BASE_INFO: DocsBase = {', ...rows(rep.info), '};', '',
  ].join('\n'));
}

function writeCatalog(dec, rep) {
  const old = fs.readFileSync(catalogFile, 'utf8');
  fs.writeFileSync(catalogFile, applyToCatalog(old, dec));
  if (dec.options) fs.writeFileSync(optionsFile, JSON.stringify(cleanOptions(dec.options), null, 1).replace(/\[\n\s+([^\]{}]*?)\n\s+\]/g, (_, x) => `[${x.replace(/\n\s+/g, ' ')}]`) + '\n');
  if (dec.names) fs.writeFileSync(namesFile, JSON.stringify(cleanNames(dec.names), null, 2) + '\n');
  if (rep) writeDocsBase(rep);
  else log('Hinweis: catalog-docs-base.ts bleibt unverändert. Für den Doku-Stand --auto oder die Oberfläche verwenden.');
}

if (cmd === 'apply') {
  const file = args[1];
  if (!file) { console.error('Aufruf: apply datei.json'); process.exit(2); }
  const dec = JSON.parse(fs.readFileSync(file, 'utf8'));
  writeCatalog(dec);
  log(`catalog.ts geschrieben: ${dec.widgets.length} Service-Widgets, ${dec.info.length} Info-Widgets.`);
} else {
  const rep = await makeReport();
  log(summary(rep));
  const out = opt('--out', null);
  if (out) {
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(rep, null, 1));
    fs.writeFileSync(path.join(out, 'report.html'), renderPage(rep, null));
    log(`Bericht: ${path.join(out, 'report.html')}`);
  }
  if (flag('--report')) process.exit(0);
  if (flag('--auto')) {
    const dec = decisionsFromProposal(rep);
    writeCatalog(dec, rep);
    log(`catalog.ts geschrieben: ${dec.widgets.length} Service-Widgets, ${dec.info.length} Info-Widgets.`);
    process.exit(0);
  }
  /* UI: reachable only from this machine; writing only with this session's token */
  const token = crypto.randomBytes(16).toString('hex');
  const port = Number(opt('--port', 8099));
  const html = renderPage(rep, token);
  const server = http.createServer((req, res) => {
    const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(body); };
    if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) return send(200, html, 'text/html');
    if (req.method === 'POST' && req.url === '/apply') {
      if (req.headers['x-token'] !== token) return send(403, JSON.stringify({ error: 'Token falsch' }));
      let body = '';
      req.on('data', (d) => { body += d; if (body.length > 20e6) req.destroy(); });
      req.on('end', () => {
        try {
          const dec = JSON.parse(body);
          writeCatalog(dec, rep);
          send(200, JSON.stringify({ ok: true, widgets: dec.widgets.length, info: dec.info.length, file: path.relative(root, catalogFile) }));
        } catch (e) { send(400, JSON.stringify({ error: String(e.message || e) })); }
      });
      return;
    }
    send(404, JSON.stringify({ error: 'nicht gefunden' }));
  });
  server.listen(port, '127.0.0.1', () => {
    log(`\nVergleichs-Oberfläche: http://127.0.0.1:${port}/\nZum Beenden Strg+C.`);
  });
}
