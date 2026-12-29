// Values the homepage docs do not list themselves but link to: which option takes its values from which MDN page.
// A fixed table on purpose. A link in the docs does not say which option it is about, and pages change their layout.
import fs from 'node:fs';
import path from 'node:path';

const MDN = 'https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/';
const FORMAT = ['dateStyle', 'timeStyle', 'hourCycle', 'weekday', 'year', 'month', 'day', 'hour', 'minute', 'second', 'timeZoneName'];
export const REFS = [
  { label: 'MDN: Intl.DateTimeFormat', url: `${MDN}javascript/reference/global_objects/intl/datetimeformat/datetimeformat/index.md`, options: Object.fromEntries(FORMAT.map((k) => [`info/datetime/format.${k}`, k])) },
  { label: 'MDN: iframe', url: `${MDN}html/reference/elements/iframe/index.md`, options: { 'service/iframe/referrerPolicy': 'referrerpolicy', 'service/iframe/loadingStrategy': 'loading' } },
];

/** The values an MDN definition list names for one entry, inline ("a", "b") or as a list of its own. */
export function mdnValues(md, name) {
  const lines = md.replace(/\r/g, '').split('\n');
  const at = lines.findIndex((l) => l.startsWith(`- \`${name}\``));
  if (at < 0) return [];
  const end = lines.findIndex((l, i) => i > at && /^\S/.test(l));
  const part = lines.slice(at + 1, end < 0 ? undefined : end);
  const own = part.map((l) => l.match(/^ {4}- `"?([\w-]+)"?`/)?.[1]).filter(Boolean);
  if (own.length) return own;
  const text = part.join(' ').match(/values are\s+(.*?)(?:;|\.\s|\.$)/)?.[1] ?? '';
  return [...text.matchAll(/`"([\w-]+)"`/g)].map((m) => m[1]);
}

/** { 'info/datetime/format.month': { label, v } }. The pages are kept in the cache, a page that is missing only costs its values. */
export async function loadRefs(cacheRoot, offline, log = () => {}) {
  const dir = path.join(cacheRoot, 'refs');
  fs.mkdirSync(dir, { recursive: true });
  const out = {};
  for (const ref of REFS) {
    const file = path.join(dir, ref.url.slice(MDN.length).replace(/\//g, '__'));
    if (!offline) {
      try {
        const r = await fetch(ref.url, { signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        fs.writeFileSync(file, await r.text());
      } catch (e) { log(`${ref.label}: nicht geladen (${e.message})${fs.existsSync(file) ? ', nehme die Kopie im Zwischenspeicher' : ''}.`); }
    }
    if (!fs.existsSync(file)) { log(`${ref.label}: keine Werte, die Seite fehlt im Zwischenspeicher.`); continue; }
    const md = fs.readFileSync(file, 'utf8');
    for (const [option, name] of Object.entries(ref.options)) {
      const v = mdnValues(md, name);
      if (v.length > 1) out[option] = { label: ref.label, v };
      else log(`${ref.label}: keine Werte für ${name} gefunden. Aufbau der Seite geändert?`);
    }
  }
  return out;
}
