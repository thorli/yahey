import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));
const css = fs.readFileSync(path.join(here, '../src/styles/tokens.css'), 'utf8');

/** Reads the variables of a block whose selector contains `selector`. */
function block(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error('Block nicht gefunden: ' + selector);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('\n}', start));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

const dark = block(':root[data-theme="dark"] {');
const light = { ...dark, ...block(':root[data-theme="light"] {') };

const resolve = (vars: Record<string, string>, name: string): [number, number, number] => {
  let v = vars[name];
  if (v === undefined) throw new Error('Token fehlt: ' + name);
  for (let i = 0; i < 5 && v.startsWith('var('); i++) v = vars[v.slice(4, -1).trim()];
  const parts = v.split('/')[0].trim().split(/\s+/).map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) throw new Error(`Kein RGB-Wert für ${name}: ${v}`);
  return parts as [number, number, number];
};
const luminance = ([r, g, b]: [number, number, number]) => {
  const f = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a: [number, number, number], b: [number, number, number]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const GROUNDS = ['--bg', '--surface', '--sunken'];

/** [token, minimum contrast, reason] – text from 4.5, hints from 7, borders of input fields from 3 (WCAG 1.4.11). */
const RULES: Array<[string, number]> = [
  ['--fg', 7], ['--fg-2', 7], ['--muted', 7], ['--faint', 4.5],
  ['--accent', 4.5], ['--danger', 4.5], ['--success', 4.5], ['--warn', 4.5],
  ['--line', 3],
  // scales that the existing code uses via Tailwind classes (text)
  ['--c-slate-100', 7], ['--c-slate-200', 7], ['--c-slate-300', 7], ['--c-slate-400', 7], ['--c-slate-500', 4.5],
  ['--c-sky-300', 4.5], ['--c-sky-400', 4.5], ['--c-rose-300', 4.5], ['--c-rose-400', 4.5],
  ['--c-emerald-400', 4.5], ['--c-amber-300', 4.5], ['--c-amber-400', 4.5],
];

const paper = { ...light, ...block(':root[data-theme="light"][data-tone="paper"] {') };
const sage = { ...light, ...block(':root[data-theme="light"][data-tone="sage"] {') };

const paperDark = { ...dark, ...block(':root[data-theme="dark"][data-tone="paper"] {') };
const sageDark = { ...dark, ...block(':root[data-theme="dark"][data-tone="sage"] {') };

describe.each([
  ['dunkel', dark], ['dunkel/Papier', paperDark], ['dunkel/Salbei', sageDark],
  ['hell', light], ['hell/Papier', paper], ['hell/Salbei', sage],
] as const)('Kontrast im Theme %s', (_n, vars) => {
  for (const ground of GROUNDS) {
    for (const [token, min] of RULES) {
      it(`${token} on ${ground} ≥ ${min}:1`, () => {
        const ratio = contrast(resolve(vars, token), resolve(vars, ground));
        expect(ratio, `${token} auf ${ground}: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(min);
      });
    }
  }

  it('text on the hover/active surface of the existing code (slate-800) ≥ 4.5:1', () => {
    for (const token of ['--fg', '--muted', '--c-slate-100', '--c-slate-200', '--c-slate-300', '--c-slate-400', '--c-slate-500', '--c-sky-300', '--c-sky-400']) {
      expect(contrast(resolve(vars, token), resolve(vars, '--c-slate-800')), token).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('white text on filled accent surfaces (sky-600, sky-700) ≥ 4.5:1', () => {
    for (const bg of ['--c-sky-600', '--c-sky-700', '--accent-strong']) {
      expect(contrast(resolve(vars, '--on-accent'), resolve(vars, bg)), bg).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('scaling', () => {
  it('root font size: 16 px default, 18 px from 2400 px, 24 px from 3200 px width', () => {
    expect(css).toMatch(/--base:\s*16px/);
    expect(css).toMatch(/@media \(min-width: 2400px\)[^}]*--base:\s*18px/);
    expect(css).toMatch(/@media \(min-width: 3200px\)[^}]*--base:\s*24px/);
  });
});

describe('protection against too small font sizes in the code', () => {
  const files: string[] = [];
  const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else if (/\.(tsx?|css)$/.test(e.name) && e.name !== 'homepage.css') files.push(p); // homepage.css: the sizes of homepage itself, see there
  });
  walk(path.join(here, '../src'));

  it('no fixed pixel font sizes below 12 px (text-[Npx], font-size: Npx)', () => {
    const bad: string[] = [];
    for (const f of files) {
      fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        for (const m of line.matchAll(/text-\[(\d+(?:\.\d+)?)px\]|font-size:\s*(\d+(?:\.\d+)?)px/g)) {
          if (Number(m[1] ?? m[2]) < 12) bad.push(`${path.relative(path.join(here, '..'), f)}:${i + 1} ${m[0]}`);
        }
      });
    }
    expect(bad).toEqual([]);
  });
});
