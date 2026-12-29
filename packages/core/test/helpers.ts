import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const here = path.dirname(fileURLToPath(import.meta.url));
export const fixtureDir = path.join(here, 'fixtures');

export const readFixtures = () =>
  fs.readdirSync(fixtureDir).sort().map((name: string) => ({ name, text: fs.readFileSync(path.join(fixtureDir, name), 'utf8') }));

/** Translator dummy: returns keys together with parameters so that messages can be checked. */
export const t = (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key);

/**
 * Makes a YAML text comparable: all leaf values are flattened to "path -> text",
 * comments and spelling (quotes, numbers as text) do not matter.
 */
export function flatten(text: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (v: unknown, p: string) => {
    if (Array.isArray(v)) {
      if (!v.length) out.set(p, '[]');
      v.forEach((x, i) => walk(x, `${p}[${i}]`));
    } else if (v && typeof v === 'object') {
      const e = Object.entries(v as Record<string, unknown>);
      if (!e.length) out.set(p, '{}');
      e.forEach(([k, x]) => walk(x, p ? `${p}.${k}` : k));
    } else out.set(p, v === null || v === undefined ? '' : String(v));
  };
  walk(parse(text, { merge: true }), '');
  return out;
}

export function diffFlat(a: Map<string, string>, b: Map<string, string>) {
  const missing: string[] = [], added: string[] = [], changed: string[] = [];
  for (const [k, v] of a) {
    if (!b.has(k)) missing.push(`${k} = ${v}`);
    else if (b.get(k) !== v) changed.push(`${k}: ${v}  →  ${b.get(k)}`);
  }
  for (const [k, v] of b) if (!a.has(k)) added.push(`${k} = ${v}`);
  return { missing, added, changed };
}
