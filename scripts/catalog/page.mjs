// Comparison UI as a single HTML page (data embedded, no network needed).
// Note: the client code deliberately contains no backticks or ${…}, so that it fits into the template unchanged.

import { catalogOptions } from '../../packages/core/src/catalog-docs.ts';
import { plainSpec, resultOptions } from './build.mjs';

const CSS = String.raw`
:root{--bg:#1c1a18;--surface:#292623;--surface2:#36322e;--sunken:#11100e;--line:#827c74;--soft:#48443e;--fg:#f0ede8;--fg2:#d5d1ca;--muted:#b8b3aa;--accent:#6ebef5;--accent2:#1f3a52;--danger:#fb7185;--ok:#4ade80;--warn:#fbbf24;--new:#a78bfa}
@media (prefers-color-scheme:light){:root{--bg:#e1dfdb;--surface:#f0eeea;--surface2:#d2cfc9;--sunken:#faf9f6;--line:#706c66;--soft:#aca8a0;--fg:#1c1917;--fg2:#292524;--muted:#3e3a36;--accent:#075985;--accent2:#c9deea;--danger:#be123c;--ok:#166534;--warn:#854d0e;--new:#5b21b6}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.5 "Fira Sans",system-ui,"Segoe UI",sans-serif;height:100vh;display:grid;grid-template-rows:auto 1fr auto}
button,input,select,textarea{font:inherit;color:inherit}
.mono,.mono input,.mono textarea,input.mono,textarea.mono{font-family:"Fira Code",ui-monospace,Consolas,monospace}
header.top{display:flex;align-items:center;gap:.75rem;padding:.6rem 1rem;background:var(--surface);border-bottom:1px solid var(--soft);flex-wrap:wrap}
header.top h1{margin:0;font-size:1.0625rem}
.sub{color:var(--muted);font-size:.8125rem}
.tabs{display:flex;gap:.25rem;margin-left:1rem}
.tab{border:0;background:none;padding:.4rem .8rem;border-bottom:2px solid transparent;color:var(--muted);cursor:pointer;font-weight:500}
.tab[aria-selected=true]{color:var(--accent);border-bottom-color:var(--accent)}
main{display:grid;grid-template-columns:22rem 1fr;min-height:0}
.side{border-right:1px solid var(--soft);background:var(--surface);display:flex;flex-direction:column;min-height:0}
.side .tools{padding:.6rem;border-bottom:1px solid var(--soft);display:grid;gap:.5rem}
.input,.select,.area{width:100%;border:1px solid var(--line);background:var(--sunken);border-radius:8px;padding:0 .6rem;height:2.25rem;outline:none}
.area{height:auto;padding:.5rem .6rem;min-height:5rem;resize:vertical}
.input:focus,.select:focus,.area:focus{border-color:var(--accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 35%,transparent)}
.chips{display:flex;gap:.3rem;flex-wrap:wrap}
.chip{border:1px solid var(--soft);background:none;border-radius:99px;padding:.1rem .6rem;cursor:pointer;color:var(--muted);font-size:.8125rem}
.chip[aria-pressed=true]{background:var(--accent2);border-color:var(--accent);color:var(--accent)}
.list{overflow:auto;flex:1;padding:.3rem}
.item{display:flex;align-items:center;gap:.5rem;padding:.35rem .5rem;border-radius:8px;cursor:pointer;border:0;background:none;width:100%;text-align:left}
.item:hover{background:var(--surface2)} .item[aria-selected=true]{background:var(--accent2)}
.item .t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.item.off .t{opacity:.5;text-decoration:line-through}
.dot{width:.6rem;height:.6rem;border-radius:50%;flex:none;background:var(--muted)}
.s-new{background:var(--new)} .s-changed{background:var(--warn)} .s-same{background:var(--ok)} .s-removed{background:var(--danger)}
.badge{font-size:.75rem;border:1px solid var(--soft);border-radius:6px;padding:0 .35rem;color:var(--muted);flex:none}
.badge.warn{border-color:var(--warn);color:var(--warn)} .badge.edit{border-color:var(--accent);color:var(--accent)}
.detail{overflow:auto;padding:1rem 1.25rem 2rem;min-width:0}
.detail h2{margin:0 0 .25rem;font-size:1.25rem;display:flex;align-items:center;gap:.6rem;flex-wrap:wrap}
.notes{display:grid;gap:.4rem;margin:.75rem 0 1rem}
.note{border:1px solid var(--soft);border-left:3px solid var(--warn);background:var(--surface);border-radius:8px;padding:.4rem .7rem;font-size:.8125rem}
.note.info{border-left-color:var(--accent)}
section.blk{background:var(--surface);border:1px solid var(--soft);border-radius:10px;margin:0 0 1rem}
section.blk>h3{margin:0;padding:.55rem .8rem;font-size:.9375rem;border-bottom:1px solid var(--soft);display:flex;align-items:center;gap:.6rem}
section.blk>h3 .sp{margin-left:auto}
.body{padding:.7rem .8rem}
table{border-collapse:collapse;width:100%}
th{text-align:left;font-weight:600;color:var(--muted);font-size:.8125rem;padding:.2rem .4rem}
td{padding:.2rem .4rem;vertical-align:top}
td.k{white-space:nowrap}
.v{display:block;padding:.3rem .5rem;border-radius:6px;background:var(--sunken);border:1px solid var(--soft);min-height:2rem;word-break:break-all;font-size:.8125rem}
.v.none{opacity:.45;font-style:italic}
.v.diff{border-color:var(--warn)}
.fchips{display:flex;flex-wrap:wrap;gap:.4rem}
.fc{display:flex;align-items:center;gap:.35rem;border:1px solid var(--line);border-radius:8px;padding:.15rem .5rem;background:var(--sunken)}
.fc.off{opacity:.55;border-style:dashed}
.src{font-size:.6875rem;font-weight:700;border-radius:4px;padding:0 .25rem;color:var(--sunken)}
.src.k{background:var(--muted)} .src.d{background:var(--accent)} .src.q{background:var(--new)} .src.r{background:var(--ok)} .src.i{background:var(--warn)}
.opt{border-top:1px solid var(--soft);padding:.35rem 0}.opt>summary{display:flex;gap:.5rem;align-items:center;flex-wrap:wrap;color:var(--fg)}
.opt .in{display:grid;grid-template-columns:7rem minmax(0,1fr);gap:.5rem .75rem;align-items:center;padding:.5rem 0 .6rem 1rem}
.opt .select{max-width:20rem}.fc button{border:0;background:none;cursor:pointer;color:var(--muted);padding:0 .1rem}
.btn{display:inline-flex;align-items:center;gap:.4rem;height:2.25rem;padding:0 .8rem;border-radius:8px;border:1px solid var(--line);background:var(--surface);cursor:pointer;white-space:nowrap}
.btn:hover{border-color:var(--accent)} .btn.sm{height:2rem;padding:0 .6rem;font-size:.8125rem}
.btn.primary{background:var(--accent);color:var(--sunken);border-color:var(--accent);font-weight:600}
.btn[disabled]{opacity:.45;cursor:default}
.chg{border-color:var(--warn)!important;background:color-mix(in srgb,var(--warn) 16%,transparent)!important}
tr.chg>td{background:color-mix(in srgb,var(--warn) 12%,transparent)}
tr.chg>td .input{background:color-mix(in srgb,var(--warn) 16%,var(--sunken))}
.tag{font-size:.6875rem;font-weight:700;border-radius:4px;padding:0 .3rem;background:var(--warn);color:var(--sunken);font-family:system-ui,sans-serif}
.hint{margin:.5rem 0 0;font-size:.8125rem;color:var(--muted);display:flex;align-items:center;gap:.4rem}
.hint .dot{background:var(--warn)}
a{color:var(--accent)}
.ext{display:inline-flex;align-items:center;gap:.25rem}
@media (max-width:900px){body{height:auto;min-height:100vh;grid-template-rows:auto auto auto}main{grid-template-columns:1fr}.side{max-height:45vh;border-right:0;border-bottom:1px solid var(--soft)}.three{grid-template-columns:1fr}}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.three{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.6rem}
.three label{display:block;font-size:.8125rem;color:var(--muted);margin-bottom:.2rem}
footer.bar{display:flex;align-items:center;gap:.6rem;padding:.6rem 1rem;background:var(--surface);border-top:1px solid var(--soft);flex-wrap:wrap}
footer.bar .msg{margin-left:auto;font-size:.8125rem}
.ok{color:var(--ok)} .err{color:var(--danger)}
pre{margin:0;white-space:pre-wrap;word-break:break-word;font-size:.8125rem}
details>summary{cursor:pointer;color:var(--muted);padding:.2rem 0}
input[type=checkbox]{accent-color:var(--accent);width:1rem;height:1rem}
.legend{display:flex;gap:.8rem;flex-wrap:wrap;font-size:.8125rem;color:var(--muted);padding:.2rem .6rem .5rem}
.legend span{display:inline-flex;align-items:center;gap:.3rem}
`;

const JS = String.raw`
var DATA = JSON.parse(document.getElementById('data').textContent);
var TOKEN = document.getElementById('data').dataset.token || '';
var STORE = 'yahey-catalog2:' + DATA.meta.sha;
var STATUS_TXT = { 'new': 'neu', changed: 'geändert', same: 'gleich', removed: 'nur im alten Katalog' };
var FLAG_TXT = {
  'fields-differ': function (f) { return 'Doku und Quellcode nennen unterschiedliche fields-Werte. Nur in der Doku: ' + (f.onlyDoc.join(', ') || '–') + '. Nur im Quellcode: ' + (f.onlySrc.join(', ') || '–') + '. Vorschlag folgt dem Quellcode.'; },
  'doc-no-list': function () { return 'Die Doku nennt keine fields-Liste, der Quellcode kennt Felder. Vorschlag: Felder aus dem Quellcode.'; },
  'dynamic': function () { return 'Der Quellcode baut Beschriftungen teilweise dynamisch zusammen; die erkannte Feldliste kann unvollständig sein. Bitte prüfen.'; },
  'src-no-fields': function () { return 'Im Quellcode wurden keine Felder erkannt. Es bleiben die Werte aus Doku oder altem Katalog.'; },
  'no-doc': function () { return 'Zu diesem Typ gibt es im Quellcode, aber keine Doku-Seite. Konfig-Schlüssel stammen aus dem alten Katalog.'; },
  'no-source': function () { return 'Zu diesem Typ gibt es eine Doku-Seite, aber keinen Eintrag im Quellcode (widgets.js).'; },
  'name-override': function (f) { return 'Der Anzeigename kommt aus names.json: "' + f.name + '". Die Doku nennt "' + (f.docTitle || '-') + '".'; },
  'name-drift': function (f) { return 'Die Doku hat den Titel geändert: vorher "' + (f.was || '-') + '", jetzt "' + (f.now || '-') + '". Dein Name "' + f.name + '" bleibt; in names.json anpassen, wenn die Doku besser ist.'; },
  'option-values': function (f) { return f.key + ': Der Quellcode kennt Werte, die die Doku nicht nennt: ' + f.only.join(', ') + '. Sie stehen im Vorschlag.'; },
  'option-name': function (f) { return f.key + ': Die Doku schreibt "' + f.key + '", der Quellcode liest "' + f.other + '". ' + (f.dead ? 'homepage reicht "' + f.other + '" aber nicht an das Widget weiter (service-helpers.js). Die Option wirkt in dieser Version also in keiner Schreibweise.' : 'Unten entscheiden, welcher Name in den Katalog kommt.'); },
  'option-done': function (f) { return f.key + ': Die Doku sagt jetzt dasselbe wie deine Korrektur. Sie ist überflüssig und kann weg.'; },
  'option-drift': function (f) { return f.key + ': Die Doku hat sich seit deiner Korrektur geändert. Damals: ' + specText(f.was) + '. Jetzt: ' + specText(f.now) + '. Deine Korrektur gilt weiter.'; },
  'keys-differ': function () { return 'Die Konfig-Schlüssel der Doku weichen vom alten Katalog ab.'; }
};

var KIND_TXT = { text: 'Text', 'switch': 'Schalter', list: 'feste Liste', free: 'Vorschläge', multi: 'Mehrfachauswahl' };
var KIND_HINT = {
  text: 'Im Editor ein Textfeld.',
  'switch': 'Im Editor ein Schalter für true und false. Über den Stift geht auch ein eigener Wert.',
  list: 'Im Editor eine Auswahlliste. Der letzte Eintrag „Eigener Wert …“ erlaubt alles andere.',
  free: 'Im Editor ein Textfeld mit Vorschlägen. Endet ein Wert mit einem Doppelpunkt, tippt man den Rest dahinter.',
  multi: 'Im Editor mehrere Werte zum An- und Abwählen, dazu eigene. Eine Werteliste ist nicht nötig.'
};
function specText(o) { return o ? KIND_TXT[o.k] + (o.v ? ' (' + o.v.join(', ') + ')' : '') + (o.d ? ', Standard ' + o.d : '') : 'nicht genannt'; }

/* ---------------- kleine DOM-Hilfe ---------------- */
function h(tag, attrs) {
  var el = document.createElement(tag);
  attrs = attrs || {};
  Object.keys(attrs).forEach(function (k) {
    var v = attrs[k];
    if (v === null || v === undefined || v === false) return;
    if (k === 'class') el.className = v;
    else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else if (k === 'disabled') el.disabled = true;
    else el.setAttribute(k, v === true ? '' : v);
  });
  for (var i = 2; i < arguments.length; i++) {
    var c = arguments[i];
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) c.forEach(function (x) { if (x) el.append(x.nodeType ? x : document.createTextNode(String(x))); });
    else el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}
var same = function (a, b) { return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b); };
var clone = function (x) { return JSON.parse(JSON.stringify(x)); };

/* ---------------- Entscheidungen ---------------- */
/* svc-Entscheidung: { include, n, s, d, b, f:[{k,v,on}], a:[{k,on}] }   info: { include, label, doc, verified, f:[{k,v,on}] } */
function initSvc(w) {
  var e = w.proposal.entry, f = [], seen = {};
  e.f.forEach(function (p) { f.push({ k: p[0], v: p[1], on: true }); seen[p[0]] = 1; });
  [w.doc ? w.doc.f : [], w.cur ? w.cur.f : []].forEach(function (list) { list.forEach(function (p) { if (!seen[p[0]]) { seen[p[0]] = 1; f.push({ k: p[0], v: p[1], on: false }); } }); });
  var a = [], sa = {};
  (e.a || []).forEach(function (k) { a.push({ k: k, on: true }); sa[k] = 1; });
  [w.src ? w.src.fields : [], w.doc && w.doc.allowed ? w.doc.allowed : [], w.cur && w.cur.a ? w.cur.a : []].forEach(function (list) { list.forEach(function (k) { if (!sa[k]) { sa[k] = 1; a.push({ k: k, on: false }); } }); });
  return { include: w.proposal.include, n: e.n, s: e.s, d: e.d || '', b: e.b || '', f: f, a: a };
}
function initInfo(w) {
  var e = w.proposal.entry, f = [], seen = {};
  e.fields.forEach(function (p) { f.push({ k: p[0], v: p[1], on: true }); seen[p[0]] = 1; });
  [w.doc ? w.doc.fields : [], w.cur ? w.cur.fields : []].forEach(function (list) { list.forEach(function (p) { if (!seen[p[0]]) { seen[p[0]] = 1; f.push({ k: p[0], v: p[1], on: false }); } }); });
  return { include: w.proposal.include, label: e.label, doc: e.doc, verified: e.verified, f: f };
}
function svcEntry(w, d) {
  var e = { s: d.s, t: w.t, n: d.n };
  if (d.d) e.d = d.d;
  e.f = d.f.filter(function (r) { return r.on; }).map(function (r) { return [r.k, r.v]; });
  var a = d.a.filter(function (r) { return r.on; }).map(function (r) { return r.k; });
  if (a.length) e.a = a;
  if (d.b && d.b.trim()) e.b = d.b;
  return withOptions(e, e.f, w, 'service');
}
function infoEntry(w, d) {
  var e = { type: w.t, label: d.label, doc: d.doc, verified: !!d.verified, fields: d.f.filter(function (r) { return r.on; }).map(function (r) { return [r.k, r.v]; }) };
  return withOptions(e, e.fields, w, 'info');
}
/* What the catalog says about the options: the proposal with the corrections over it. Without a docs page the old entry stays. */
function withOptions(e, template, w, kind) {
  var fixes = (state.options[kind] || {})[w.t];
  var o = w.doc || fixes ? resultOptions(template, w.opts, fixes) : w.cur && w.cur.o;
  if (o) e.o = o;
  return e;
}
var state = { tab: 'svc', sel: { svc: DATA.widgets[0] && DATA.widgets[0].t, info: DATA.info[0] && DATA.info[0].t }, q: '', st: 'all', dec: { svc: {}, info: {} } };
DATA.widgets.forEach(function (w) { state.dec.svc[w.t] = initSvc(w); });
DATA.info.forEach(function (w) { state.dec.info[w.t] = initInfo(w); });
var VISITED = {};
try { var saved = JSON.parse(localStorage.getItem(STORE) || 'null'); if (saved) { Object.keys(saved.svc || {}).forEach(function (t) { if (state.dec.svc[t]) state.dec.svc[t] = saved.svc[t]; }); Object.keys(saved.info || {}).forEach(function (t) { if (state.dec.info[t]) state.dec.info[t] = saved.info[t]; }); } } catch (e) {}
/* names.json: permanent display names; kept in the browser until written */
state.names = clone(DATA.names || { service: {}, info: {} });
try { var savedNames = JSON.parse(localStorage.getItem(STORE + ':names') || 'null'); if (savedNames) state.names = savedNames; } catch (e) {}
/* options.json: corrections of options. A copy in the browser only counts while the file is still the one it was made from. */
state.options = clone(DATA.options); state.open = {};
try { var so = JSON.parse(localStorage.getItem(STORE + ':options') || 'null'); if (so && same(so.base, DATA.options)) state.options = so.now; } catch (e) {}
function save() { try { localStorage.setItem(STORE + ':options', JSON.stringify({ base: DATA.options, now: state.options })); localStorage.setItem(STORE, JSON.stringify(state.dec)); localStorage.setItem(STORE + ':names', JSON.stringify(state.names)); } catch (e) {} }

function itemsOf(tab) { return tab === 'svc' ? DATA.widgets : DATA.info; }
function entryOf(tab, w) { return tab === 'svc' ? svcEntry(w, state.dec.svc[w.t]) : infoEntry(w, state.dec.info[w.t]); }
function decOf(tab, w) { return state.dec[tab][w.t]; }
function defaultDec(tab, w) { return tab === 'svc' ? initSvc(w) : initInfo(w); }
/* changed compared to the old catalog? */
function diffKeys(tab, w) {
  var d = decOf(tab, w);
  if (!d.include) return w.cur ? ['entfernt'] : [];
  if (!w.cur) return ['neu'];
  var e = entryOf(tab, w), c = w.cur, out = [];
  (tab === 'svc' ? ['s', 'd', 'n', 'f', 'a', 'b', 'o'] : ['label', 'doc', 'verified', 'fields', 'o']).forEach(function (k) { if (!same(e[k], c[k])) out.push(k); });
  return out;
}
function kindOf(tab) { return tab === 'svc' ? 'service' : 'info'; }
function edited(tab, w) { var k = kindOf(tab); return !same(decOf(tab, w), defaultDec(tab, w)) || !same(state.options[k][w.t] || {}, DATA.options[k][w.t] || {}); }

/* ---------------- Ansicht ---------------- */
var app = document.getElementById('app');
function render() {
  var tab = state.tab, items = itemsOf(tab);
  var counts = { all: items.length, 'new': 0, changed: 0, same: 0, removed: 0, warn: 0, edited: 0, todo: 0 };
  var todo = function (w) { return w.flags.some(function (f) { return f.k !== 'name-override'; }) || w.status === 'new' || w.status === 'changed'; };
  items.forEach(function (w) { counts[w.status]++; if (w.flags.length) counts.warn++; if (todo(w)) counts.todo++; if (edited(tab, w)) counts.edited++; });
  var totalChanges = 0;
  DATA.widgets.forEach(function (w) { if (diffKeys('svc', w).length) totalChanges++; });
  DATA.info.forEach(function (w) { if (diffKeys('info', w).length) totalChanges++; });

  var q = state.q.trim().toLowerCase();
  var shown = items.filter(function (w) {
    if (q && w.t.toLowerCase().indexOf(q) < 0 && !(w.doc && (w.doc.title || '').toLowerCase().indexOf(q) >= 0)) return false;
    if (state.st === 'warn') return w.flags.length > 0;
    if (state.st === 'edited') return edited(tab, w);
    if (state.st === 'todo') return todo(w);
    if (state.st === 'all') return true;
    return w.status === state.st;
  });

  var stChip = function (k, label) { return h('button', { class: 'chip', 'aria-pressed': state.st === k ? 'true' : 'false', onclick: function () { state.st = k; render(); } }, label + ' ' + counts[k]); };
  var side = h('div', { class: 'side' },
    h('div', { class: 'tools' },
      h('input', { class: 'input', placeholder: 'Suchen …', value: state.q, id: 'q', oninput: function (e) { state.q = e.target.value; var pos = e.target.selectionStart; render(); var el = document.getElementById('q'); el.focus(); el.setSelectionRange(pos, pos); } }),
      h('div', { class: 'chips' }, stChip('all', 'alle'), stChip('todo', 'neu und Hinweise'), stChip('new', 'neu'), stChip('changed', 'geändert'), stChip('same', 'gleich'), stChip('removed', 'nur alt'), stChip('warn', 'Hinweise'), stChip('edited', 'von mir geändert'))),
    h('div', { class: 'legend' },
      h('span', null, h('i', { class: 'dot s-new' }), 'neu'), h('span', null, h('i', { class: 'dot s-changed' }), 'geändert'), h('span', null, h('i', { class: 'dot s-same' }), 'gleich'), h('span', null, h('i', { class: 'dot s-removed' }), 'nur im alten Katalog')),
    h('div', { class: 'list' }, shown.map(function (w) {
      var d = decOf(tab, w);
      return h('button', { class: 'item' + (d.include ? '' : ' off'), 'aria-selected': state.sel[tab] === w.t ? 'true' : 'false', onclick: function () { state.sel[tab] = w.t; render(); } },
        h('i', { class: 'dot s-' + w.status, title: STATUS_TXT[w.status] }),
        h('span', { class: 't mono' }, w.t),
        w.flags.length ? h('span', { class: 'badge warn', title: 'Hinweise' }, '⚠ ' + w.flags.length) : null,
        edited(tab, w) ? h('span', { class: 'badge edit', title: 'von dir geändert' }, '✎') : null);
    })));

  var sel = items.filter(function (w) { return w.t === state.sel[tab]; })[0];
  var detail = h('div', { class: 'detail' }, sel ? (tab === 'svc' ? viewSvc(sel) : viewInfo(sel)) : h('p', { class: 'sub' }, 'Kein Eintrag gewählt.'));

  var bar = h('footer', { class: 'bar' },
    h('span', null, totalChanges + ' Einträge weichen vom heutigen Katalog ab'),
    h('button', { class: 'btn sm', onclick: function () { if (confirm('Alle Auswahlen auf den Vorschlag zurücksetzen?')) { DATA.widgets.forEach(function (w) { state.dec.svc[w.t] = initSvc(w); }); DATA.info.forEach(function (w) { state.dec.info[w.t] = initInfo(w); }); state.options = clone(DATA.options); save(); render(); } } }, 'Alles auf Vorschlag'),
    h('button', { class: 'btn sm', onclick: downloadJson }, 'Auswahl als JSON speichern'),
    h('button', { class: 'btn primary', disabled: !TOKEN, title: TOKEN ? '' : 'Nur verfügbar, wenn die Seite von scripts/update-catalog.mjs bereitgestellt wird', onclick: writeCatalog }, 'In catalog.ts schreiben'),
    h('span', { class: 'msg', id: 'msg' }, ''));

  var top = h('header', { class: 'top' },
    h('h1', null, 'Katalog-Abgleich'),
    h('span', { class: 'sub' }, 'homepage ' + DATA.meta.name + ' · ' + String(DATA.meta.sha).slice(0, 7) + ' · ' + String(DATA.meta.date).slice(0, 10)),
    h('div', { class: 'tabs', role: 'tablist' },
      h('button', { class: 'tab', role: 'tab', 'aria-selected': tab === 'svc' ? 'true' : 'false', onclick: function () { state.tab = 'svc'; state.st = 'all'; render(); } }, 'Service-Widgets (' + DATA.widgets.length + ')'),
      h('button', { class: 'tab', role: 'tab', 'aria-selected': tab === 'info' ? 'true' : 'false', onclick: function () { state.tab = 'info'; state.st = 'all'; render(); } }, 'Info-Widgets (' + DATA.info.length + ')')));

  var scroll = (app.querySelector('.detail') || {}).scrollTop || 0;
  app.replaceChildren(top, h('main', null, side, detail), bar);
  var nd = app.querySelector('.detail'); if (nd && nd.dataset) nd.scrollTop = scroll;
}

/* External link: opens in a new tab, without a connection to this page, with an arrow symbol and a hint for screen readers */
function extLink(href, text) {
  var ns = 'http://www.w3.org/2000/svg';
  var svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '12'); svg.setAttribute('height', '12'); svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '2.2'); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
  var p = document.createElementNS(ns, 'path'); p.setAttribute('d', 'M7 17 17 7M8 7h9v9'); svg.append(p);
  return h('a', { href: href, target: '_blank', rel: 'noopener noreferrer', class: 'ext', title: text + ' (externer Link, öffnet in neuem Tab)' }, text, svg, h('span', { class: 'sr' }, ' (externer Link, öffnet in neuem Tab)'));
}

function head(w, tab) {
  var d = decOf(tab, w);
  var ref = DATA.meta.sha;
  var links = [];
  if (tab === 'svc' && w.doc) links.push(extLink('https://gethomepage.dev/widgets/services/' + w.doc.slug + '/', 'Doku-Seite'));
  if (tab === 'info' && w.doc) links.push(extLink('https://gethomepage.dev/widgets/info/' + w.doc.slug + '/', 'Doku-Seite'));
  if (tab === 'svc' && w.src && w.src.file) links.push(extLink('https://github.com/gethomepage/homepage/blob/' + ref + '/' + w.src.file, 'Quellcode (component.jsx)'));
  var notes = w.flags.map(function (f) { var t = FLAG_TXT[f.k]; return h('div', { class: 'note' }, t ? t(f) : f.k); });
  if (w.aliasOf) notes.unshift(h('div', { class: 'note info' }, 'Alias: homepage behandelt "' + w.t + '" wie "' + w.aliasOf + '" (container.jsx). Doku und Felder stammen vom Ziel.'));
  if (w.status === 'removed') notes.unshift(h('div', { class: 'note' }, 'Dieser Typ steht nur im alten Katalog, weder in Doku noch im Quellcode. Vorschlag: entfernen.'));
  return [
    h('h2', null, h('span', { class: 'mono' }, w.t), h('span', { class: 'badge' }, STATUS_TXT[w.status]),
      edited(tab, w) ? h('span', { class: 'badge edit' }, '✎ von dir geändert') : null,
      h('label', { style: 'font-size:.875rem;font-weight:400;display:inline-flex;gap:.4rem;align-items:center' },
        h('input', { type: 'checkbox', checked: d.include, onchange: function (e) { d.include = e.target.checked; save(); render(); } }), 'im Katalog behalten')),
    h('div', { class: 'sub' }, links.length ? links.reduce(function (acc, l, i) { if (i) acc.push(' · '); acc.push(l); return acc; }, []) : 'keine Links'),
    h('div', { class: 'notes' }, notes),
    h('div', { class: 'hint' }, h('i', { class: 'dot' }), w.cur ? 'Gelb markiert: gegenüber dem alten Katalog neu, entfallen oder geändert.' : 'Neuer Eintrag: Er ist im alten Katalog nicht vorhanden.'),
    h('div', { style: 'margin-bottom:1rem' }, h('button', { class: 'btn sm', onclick: function () { state.dec[tab][w.t] = defaultDec(tab, w); var k = kindOf(tab); if (DATA.options[k][w.t]) state.options[k][w.t] = clone(DATA.options[k][w.t]); else delete state.options[k][w.t]; save(); render(); } }, 'Auf Vorschlag zurücksetzen'))
  ];
}

/* Yellow (like the "changed" dot) = changed compared to the old catalog: new, removed or different value */
function val(v, other) {
  if (v === undefined || v === null || v === '') return h('span', { class: 'v none' }, '–');
  return h('span', { class: 'v mono' + (other !== undefined && !same(v, other) ? ' diff' : '') }, String(v));
}
function secTitle(title, n, sub) {
  return h('h3', null, title,
    n ? h('span', { class: 'badge warn', title: 'Unterschiede zum alten Katalog' }, n + (n === 1 ? ' Änderung' : ' Änderungen')) : null,
    sub ? h('span', { class: 'sub' }, sub) : null);
}
function chgTag(t) { return t ? h('span', { class: 'tag' }, t) : null; }
/* Rows "Display name", "Docs page" … : result field turns yellow if it differs from the old catalog */
function textRow(label, curV, docV, d, key, hasCur) {
  var chg = function (v) { return hasCur && (v || '') !== (curV === undefined || curV === null ? '' : String(curV)); };
  var input = h('input', { class: 'input mono' + (chg(d[key]) ? ' chg' : ''), value: d[key] || '', oninput: function (e) { d[key] = e.target.value; e.target.classList.toggle('chg', chg(e.target.value)); save(); } });
  return { chg: chg(d[key]), row: h('tr', null, h('td', { class: 'k' }, label), h('td', null, val(curV, docV)), h('td', null, val(docV, curV)), h('td', null, input)) };
}
/* State of a key-value pair compared to the old catalog */
function pairState(r, curHas, curVal, hasCur) {
  if (!hasCur) return '';
  if (r.on && !curHas) return 'neu';
  if (!r.on && curHas) return 'entfällt';
  if (r.on && curHas && String(curVal) !== String(r.v)) return 'geändert';
  return '';
}
function pairTable(d, curF, docF, hasCur, withKeyHead) {
  var n = 0;
  var rows = d.f.map(function (r) {
    var has = Object.prototype.hasOwnProperty.call(curF, r.k);
    var st = pairState(r, has, curF[r.k], hasCur);
    if (st) n++;
    var tr = h('tr', { class: st ? 'chg' : '' });
    var tagCell = h('td', { class: 'k mono' }, r.k, ' ', chgTag(st));
    var input = h('input', { class: 'input mono' + (hasCur && r.on && has && String(curF[r.k]) !== String(r.v) ? ' chg' : ''), value: r.v, disabled: !r.on,
      oninput: function (e) {
        r.v = e.target.value; save();
        var s2 = pairState(r, has, curF[r.k], hasCur);
        tr.classList.toggle('chg', !!s2); e.target.classList.toggle('chg', hasCur && r.on && has && String(curF[r.k]) !== String(r.v));
        tagCell.replaceChildren(r.k, ' ', chgTag(s2) || '');
      } });
    tr.append(
      h('td', null, h('input', { type: 'checkbox', checked: r.on, title: 'aufnehmen', onchange: function (e) { r.on = e.target.checked; save(); render(); } })),
      tagCell, h('td', null, val(curF[r.k], docF[r.k])), h('td', null, val(docF[r.k], curF[r.k])), h('td', null, input));
    return tr;
  });
  var table = rows.length
    ? h('table', null, h('thead', null, h('tr', null, h('th'), h('th', null, 'Schlüssel'), h('th', null, 'Alter Katalog'), h('th', null, 'Doku'), h('th', null, 'Ergebnis'))), h('tbody', null, rows))
    : h('p', { class: 'sub' }, 'Nichts bekannt.');
  return { n: n, table: table };
}

function generalBlock(w, rowsList) {
  var n = rowsList.filter(function (r) { return r && r.chg; }).length;
  return h('section', { class: 'blk' }, secTitle('1. Allgemein', n), h('div', { class: 'body' },
    h('table', null, h('thead', null, h('tr', null, h('th'), h('th', null, 'Alter Katalog'), h('th', null, 'Doku'), h('th', null, 'Ergebnis'))),
      h('tbody', null, rowsList.filter(Boolean).map(function (r) { return r.row; })))));
}

/* Row to keep a display name permanently in names.json (survives later catalog updates) */
function nameRow(tab, w, d, key) {
  var kind = tab === 'svc' ? 'service' : 'info';
  var map = state.names[kind] = state.names[kind] || {};
  var ov = map[w.t], docTitle = w.doc && w.doc.title ? w.doc.title : null;
  var drift = ov && (ov.docTitle || null) !== docTitle;
  var btn = function (label, fn, title) { return h('button', { class: 'btn sm', title: title || '', onclick: function () { fn(); save(); render(); } }, label); };
  var cells = [];
  if (!ov) {
    var differs = !!d[key] && d[key] !== docTitle;
    cells.push(h('span', { class: 'sub' }, differs ? 'Der Name weicht von der Doku ab und gilt nur für diesen Lauf.' : 'Der Name entspricht der Doku.'), ' ',
      btn('Dauerhaft festlegen', function () { map[w.t] = { name: d[key], docTitle: docTitle }; }, 'In names.json eintragen'));
    if (!differs) cells[cells.length - 1].disabled = true;
  } else {
    cells.push(h('span', null, 'Festgelegt: "' + ov.name + '" (Doku nannte damals "' + (ov.docTitle || '–') + '"). '));
    if (d[key] !== ov.name) cells.push(btn('Als festgelegten Namen übernehmen', function () { ov.name = d[key]; }), ' ');
    if (drift) cells.push(h('span', { class: 'note' }, 'Doku nennt jetzt "' + (docTitle || '–') + '".'), ' ', btn('Name behalten', function () { ov.docTitle = docTitle; }, 'Doku-Titel in names.json aktualisieren'), ' ');
    cells.push(btn('Doku-Titel übernehmen', function () { delete map[w.t]; d[key] = docTitle || w.t; }, 'Eintrag aus names.json entfernen'));
  }
  return { chg: !!drift, row: h('tr', null, h('td', { class: 'k' }, 'names.json'), h('td', { colspan: 3 }, cells)) };
}

/* ---------------- Werte der Optionen ---------------- */
function optionsBlock(tab, w, no) {
  var kind = kindOf(tab), fixes = state.options[kind][w.t] || {};
  var entry = entryOf(tab, w), template = {};
  (tab === 'svc' ? entry.f : entry.fields).forEach(function (p) { template[p[0]] = p[1]; });
  var was = function (key) { return plainSpec(w.opts[key] && w.opts[key].doc); };
  var setFix = function (key, o) {
    var all = state.options[kind][w.t] = state.options[kind][w.t] || {};
    if (o === undefined) delete all[key]; else all[key] = { o: o, was: was(key) };
    if (!Object.keys(all).length) delete state.options[kind][w.t];
    save(); render();
  };
  var again = function (id) { var el = document.getElementById(id); if (el) el.focus(); };
  var keys = Object.keys(w.opts);
  Object.keys(fixes).concat(Object.keys(template)).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
  var n = 0;
  var rows = keys.map(function (key) {
    var src = w.opts[key], fix = fixes[key], ex = template[key];
    var o = fix ? fix.o : src ? src.p : { k: /^(true|false)$/.test(ex) ? 'switch' : 'text' };
    var before = w.cur && w.cur.o && w.cur.o[key], now = entry.o && entry.o[key];
    var chg = !!w.cur && !same(before, now);
    if (chg) n++;
    var tags = [chg ? chgTag(before ? (now ? 'geändert' : 'entfällt') : 'neu') : null, fix ? h('span', { class: 'src i', title: src ? 'von dir geändert' : 'von dir ergänzt' }, 'I') : null, src && src.name ? h('span', { class: 'badge warn' }, '⚠ Name') : null];
    var id = w.t + '/' + key;
    var sum = h('summary', null, h('span', { class: 'mono' }, key), h('span', { class: 'badge' }, o ? KIND_TXT[o.k] : 'weggelassen'),
      h('span', { class: 'sub' }, o && o.v ? o.v.length + ' Werte' : ''), tags);
    var body = h('div', { class: 'in' });
    var change = function (f) { var c = o ? clone(o) : { k: 'text' }; if (ex === undefined && c.e === undefined) c.e = ''; f(c); if (!c.v || !c.v.length) { delete c.v; delete c.d; } if (c.d && c.v.indexOf(c.d) < 0) delete c.d; if (ex !== undefined || !c.e) delete c.e; setFix(key, c); };
    var row = function (label, content) { body.append(h('span', { class: 'sub' }, label), h('div', null, content)); };
    if (src && src.name) row('Widerspruch', ['Doku: ', h('b', { class: 'mono' }, key), ' · Quellcode: ', h('b', { class: 'mono' }, src.name), ' ',
      h('button', { class: 'btn sm', onclick: function () { var x = clone(src.p); setFix(key, null); setFix(src.name, x); } }, 'Name aus dem Quellcode'), ' ',
      h('button', { class: 'btn sm', onclick: function () { setFix(src.name, undefined); setFix(key, clone(src.p)); } }, 'Name aus der Doku')]);
    if (o) {
      row('Art', [h('select', { class: 'select', id: id + '/k', 'aria-label': 'Art von ' + key, onchange: function (e) { var k = e.target.value; change(function (c) { c.k = k; if (k === 'text' || k === 'switch') delete c.v; }); again(id + '/k'); } },
        Object.keys(KIND_TXT).map(function (k) { return h('option', { value: k, selected: k === o.k }, KIND_TXT[k]); })), h('div', { class: 'sub' }, KIND_HINT[o.k])]);
      if (o.k !== 'text' && o.k !== 'switch') {
        row('Werte', [h('div', { class: 'fchips' }, (o.v || []).map(function (v) {
          var from = (src && src.from[v]) || '';
          return h('span', { class: 'fc mono' }, v, from.split('').filter(Boolean).map(function (l) { return h('span', { class: 'src ' + l.toLowerCase(), title: { D: 'aus der Doku', Q: 'aus dem Quellcode', R: 'aus der verlinkten Referenz' + (src.ref ? ': ' + src.ref : '') }[l] }, l); }),
            from ? null : h('span', { class: 'src i', title: 'von dir oder aus dem Beispiel' }, 'I'),
            h('button', { title: v + ' entfernen', 'aria-label': v + ' entfernen', onclick: function () { change(function (c) { c.v = c.v.filter(function (x) { return x !== v; }); }); } }, '×'));
        }), h('input', { class: 'input mono', id: id + '/v', placeholder: 'Wert ergänzen und Enter', 'aria-label': 'Wert für ' + key + ' ergänzen', style: 'max-width:14rem', onkeydown: function (e) {
          var v = e.target.value.trim();
          if (e.key !== 'Enter' || !v) return;
          if ((o.v || []).indexOf(v) >= 0) { say(v + ' steht schon in der Liste.', 'err'); return; }
          change(function (c) { c.v = (c.v || []).concat(v); }); again(id + '/v');
        } })), o.k === 'list' && !o.v ? h('div', { class: 'err' }, 'Eine feste Liste braucht mindestens einen Wert.') : null]);
        if (o.v && o.k !== 'multi') row('Standard', h('select', { class: 'select', id: id + '/d', 'aria-label': 'Standard von ' + key, onchange: function (e) { var d = e.target.value; change(function (c) { if (d) c.d = d; else delete c.d; }); again(id + '/d'); } },
          h('option', { value: '' }, 'nicht bekannt'), o.v.map(function (v) { return h('option', { value: v, selected: v === o.d }, v); })));
      }
      if (ex === undefined) row('Beispielwert', h('input', { class: 'input mono', id: id + '/e', 'aria-label': 'Beispielwert von ' + key, value: o.e || '', onchange: function (e) { var x = e.target.value.trim(); change(function (c) { c.e = x; }); } }));
    }
    var btns = [];
    if (fix) btns.push(h('button', { class: 'btn sm', onclick: function () { setFix(key, undefined); } }, src || ex !== undefined ? 'Korrektur verwerfen' : 'Feld entfernen'), ' ');
    if (!fix && src && w.flags.some(function (f) { return f.key === key; })) btns.push(h('button', { class: 'btn sm', onclick: function () { setFix(key, clone(src.p)); } }, 'Vorschlag bestätigen'), ' ');
    if (o && src && ex === undefined) btns.push(h('button', { class: 'btn sm', onclick: function () { setFix(key, null); } }, 'Nicht in den Katalog'));
    if (btns.length) row('', btns);
    return h('details', { class: 'opt', open: !!state.open[id], ontoggle: function (e) { state.open[id] = e.target.open; } }, sum, body);
  });
  var add = function () {
    var el = document.getElementById('newopt'), key = el.value.trim();
    if (!key) return;
    if (keys.indexOf(key) >= 0 || key === 'type' || (tab === 'svc' && key === 'fields')) { say(key + ' gibt es hier schon.', 'err'); return; }
    if (!/^[\w.-]+$/.test(key) || key.slice(0, 2) === '__') { say('Ein Feldname besteht aus Buchstaben, Ziffern, Punkt und Strich.', 'err'); return; }
    state.open[w.t + '/' + key] = true;
    setFix(key, { k: 'text' }); again(w.t + '/' + key + '/k');
  };
  return h('section', { class: 'blk' }, secTitle(no + '. Werte der Optionen', n, 'D = Doku · Q = Quellcode · R = verlinkte Referenz · I = von dir. Deine Korrekturen stehen in options.json und gelten auch beim nächsten Lauf.'),
    h('div', { class: 'body' }, rows.length ? rows : h('p', { class: 'sub' }, 'Keine Optionen bekannt.'),
      h('div', { style: 'display:flex;gap:.5rem;margin-top:.7rem;flex-wrap:wrap' },
        h('input', { class: 'input mono', id: 'newopt', placeholder: 'Feld, das der Doku fehlt', 'aria-label': 'Name des neuen Feldes', style: 'max-width:20rem', onkeydown: function (e) { if (e.key === 'Enter') add(); } }),
        h('button', { class: 'btn sm', onclick: add }, 'Feld hinzufügen'))));
}

function viewSvc(w) {
  var d = state.dec.svc[w.t], hasCur = !!w.cur;
  var out = head(w, 'svc');
  /* 1. Allgemein */
  out.push(generalBlock(w, [
    textRow('Anzeigename', w.cur && w.cur.n, w.doc && w.doc.title, d, 'n', hasCur),
    nameRow('svc', w, d, 'n'),
    textRow('Doku-Seite', w.cur && w.cur.s, w.doc && w.doc.slug, d, 's', hasCur),
    (w.aliasOf || (w.cur && w.cur.d)) ? textRow('Doku-Seite des Ziels', w.cur && w.cur.d, w.doc && w.doc.slug, d, 'd', hasCur) : null
  ]));
  /* 2. Config keys */
  var curF = {}; (w.cur ? w.cur.f : []).forEach(function (p) { curF[p[0]] = p[1]; });
  var docF = {}; (w.doc ? w.doc.f : []).forEach(function (p) { docF[p[0]] = p[1]; });
  var pt = pairTable(d, curF, docF, hasCur);
  out.push(h('section', { class: 'blk' }, secTitle('2. Konfig-Schlüssel', pt.n, 'Felder, die der Editor in die Widget-Vorlage einsetzt, mit Beispielwerten (Quelle: Doku)'),
    h('div', { class: 'body' }, pt.table)));
  out.push(optionsBlock('svc', w, 3));
  /* 4. fields-Werte */
  var nA = 0;
  var chips = d.a.map(function (r) {
    var inK = w.cur && w.cur.a && w.cur.a.indexOf(r.k) >= 0, inD = w.doc && w.doc.allowed && w.doc.allowed.indexOf(r.k) >= 0, inQ = w.src && w.src.fields.indexOf(r.k) >= 0;
    var st = !hasCur ? '' : (r.on && !inK ? 'neu' : (!r.on && inK ? 'entfällt' : ''));
    if (st) nA++;
    return h('label', { class: 'fc' + (r.on ? '' : ' off') + (st ? ' chg' : '') },
      h('input', { type: 'checkbox', checked: r.on, onchange: function (e) { r.on = e.target.checked; save(); render(); } }),
      h('span', { class: 'mono' }, r.k),
      inK ? h('span', { class: 'src k', title: 'im alten Katalog' }, 'K') : null,
      inD ? h('span', { class: 'src d', title: 'in der Doku' }, 'D') : null,
      inQ ? h('span', { class: 'src q', title: 'im Quellcode erkannt' }, 'Q') : null,
      chgTag(st));
  });
  var newField = h('input', { class: 'input mono', placeholder: 'eigenen Wert hinzufügen und Enter', style: 'max-width:20rem;margin-top:.6rem', onkeydown: function (e) { if (e.key === 'Enter' && e.target.value.trim()) { d.a.push({ k: e.target.value.trim(), on: true }); save(); render(); } } });
  out.push(h('section', { class: 'blk' }, secTitle('4. Erlaubte fields-Werte', nA, 'Werte, die beim Widget unter fields angegeben werden dürfen · K = alter Katalog · D = Doku · Q = Quellcode (erkannt)'),
    h('div', { class: 'body' }, d.a.length ? h('div', { class: 'fchips' }, chips) : h('p', { class: 'sub' }, 'Keine Werte bekannt.'), newField)));
  /* 5. Verschachtelter Block */
  var bChg = function (v) { return hasCur && (v || '') !== ((w.cur && w.cur.b) || ''); };
  var bArea = function (label, text, copy) { return h('div', null, h('label', null, label, copy ? h('button', { class: 'btn sm', style: 'margin-left:.5rem', onclick: copy }, 'übernehmen') : null), h('textarea', { class: 'area mono', readonly: true, rows: 8 }, text || '')); };
  var bEdit = h('textarea', { class: 'area mono' + (bChg(d.b) ? ' chg' : ''), rows: 8, oninput: function (e) { d.b = e.target.value; e.target.classList.toggle('chg', bChg(e.target.value)); save(); } }); bEdit.value = d.b;
  out.push(h('section', { class: 'blk' }, secTitle('5. Verschachtelter Block', bChg(d.b) ? 1 : 0, 'Vorlage für Optionen mit Listen oder Unterstruktur (z. B. mappings, headers). Erscheint im Editor als Startwert bei „verschachtelte Optionen (YAML)“.'),
    h('div', { class: 'body three' },
      bArea('Alter Katalog', w.cur && w.cur.b, w.cur && w.cur.b ? function () { d.b = w.cur.b; save(); render(); } : null),
      bArea('Doku (Kommentare entfernt)', w.doc && w.doc.b, w.doc && w.doc.b ? function () { d.b = w.doc.b; save(); render(); } : null),
      h('div', null, h('label', null, 'Ergebnis'), bEdit))));
  /* Rohdaten */
  out.push(h('details', null, h('summary', null, 'Doku-Beispiel (Rohtext)'), h('section', { class: 'blk' }, h('div', { class: 'body' }, h('pre', { class: 'mono' }, w.doc ? w.doc.raw : 'keine Doku')))));
  out.push(h('details', null, h('summary', null, 'Im Quellcode erkannte Felder (Reihenfolge)'), h('section', { class: 'blk' }, h('div', { class: 'body' }, h('pre', { class: 'mono' }, w.src ? (w.src.file || 'keine component.jsx') + '\n' + (w.src.fields.join('\n') || '(keine)') : 'kein Quellcode-Eintrag')))));
  return out;
}

function viewInfo(w) {
  var d = state.dec.info[w.t], hasCur = !!w.cur;
  var out = head(w, 'info');
  var verRow = { chg: hasCur && !!d.verified !== !!w.cur.verified, row: h('tr', null, h('td', { class: 'k' }, 'geprüft (verified)'), h('td', null, val(w.cur ? String(w.cur.verified) : '')), h('td', null, val('unbekannt')),
    h('td', null, h('label', null, h('input', { type: 'checkbox', checked: d.verified, onchange: function (e) { d.verified = e.target.checked; save(); render(); } }), ' als geprüft markieren'))) };
  out.push(generalBlock(w, [
    textRow('Anzeigename', w.cur && w.cur.label, w.doc && w.doc.title, d, 'label', hasCur),
    nameRow('info', w, d, 'label'),
    textRow('Doku-Seite', w.cur && w.cur.doc, w.doc && w.doc.slug, d, 'doc', hasCur),
    verRow
  ]));
  var curF = {}; (w.cur ? w.cur.fields : []).forEach(function (p) { curF[p[0]] = p[1]; });
  var docF = {}; (w.doc ? w.doc.fields : []).forEach(function (p) { docF[p[0]] = p[1]; });
  var pt = pairTable(d, curF, docF, hasCur);
  out.push(h('section', { class: 'blk' }, secTitle('2. Optionen mit Beispielwerten', pt.n, 'Quelle: Doku'), h('div', { class: 'body' }, pt.table)));
  out.push(optionsBlock('info', w, 3));
  out.push(h('details', null, h('summary', null, 'Doku-Beispiel (Rohtext)'), h('section', { class: 'blk' }, h('div', { class: 'body' }, h('pre', { class: 'mono' }, w.doc ? w.doc.raw : 'keine Doku')))));
  return out;
}

/* ---------------- Ausgabe ---------------- */
function result() {
  return {
    meta: DATA.meta,
    names: state.names,
    options: state.options,
    widgets: DATA.widgets.filter(function (w) { return state.dec.svc[w.t].include; }).map(function (w) { return svcEntry(w, state.dec.svc[w.t]); }),
    info: DATA.info.filter(function (w) { return state.dec.info[w.t].include; }).map(function (w) { return infoEntry(w, state.dec.info[w.t]); })
  };
}
function say(t, cls) { var m = document.getElementById('msg'); if (m) { m.textContent = t; m.className = 'msg ' + (cls || ''); } }
function downloadJson() {
  var blob = new Blob([JSON.stringify(result(), null, 1)], { type: 'application/json' });
  var a = h('a', { href: URL.createObjectURL(blob), download: 'catalog-auswahl-' + DATA.meta.name + '.json' }); document.body.append(a); a.click(); a.remove();
  say('Gespeichert. Übernehmen mit: node scripts/update-catalog.mjs apply <datei>', 'ok');
}
function writeCatalog() {
  var r = result();
  if (!confirm(r.widgets.length + ' Service-Widgets und ' + r.info.length + ' Info-Widgets in packages/core/src/catalog.ts schreiben?')) return;
  say('Schreibe …');
  fetch('/apply', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Token': TOKEN }, body: JSON.stringify(r) })
    .then(function (x) { return x.json(); })
    .then(function (j) { if (j.ok) say('Geschrieben: ' + j.file + ' (' + j.widgets + ' + ' + j.info + ' Einträge). Mit git diff prüfen.', 'ok'); else say('Fehler: ' + j.error, 'err'); })
    .catch(function (e) { say('Fehler: ' + e.message, 'err'); });
}
render();
`;

/* The page lays the corrections over the proposal with the same code as the script. */
const CLIENT = `var BOOL = /^(true|false)$/;\n${[catalogOptions, plainSpec, resultOptions].map((f) => `var ${f.name} = ${f};`).join('\n')}\n`.replace(/<\//g, '<\\/');

const LS = String.fromCharCode(8232), PS = String.fromCharCode(8233);
const escScript = (s) => s.replace(/</g, '\\u003c').split(LS).join('').split(PS).join('');

export function renderPage(report, token) {
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Katalog-Abgleich – YAHEY!</title>
<style>${CSS}</style></head>
<body><div id="app" style="display:contents"></div>
<script id="data" type="application/json" data-token="${token || ''}">${escScript(JSON.stringify(report))}</script>
<script>${CLIENT}${JS}</script>
</body></html>`;
}
