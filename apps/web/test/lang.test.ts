import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ARRANGEMENTS, INFO_WIDGETS, infoOptions, parseLang } from '@hpe/core';
import { LANG_BUILTIN } from '../src/builtin-lang';
import { SETTING_CATEGORIES } from '../src/shell';

const here = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(here, '../src');

const langs = Object.fromEntries(Object.entries(LANG_BUILTIN).map(([name, text]) => [name, parseLang(text as string).strings]));

const files: string[] = [];
const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
  const p = path.join(d, e.name);
  if (e.isDirectory()) walk(p); else if (/\.tsx?$/.test(e.name)) files.push(p);
});
walk(srcDir);

/** All t("key") calls with fixed text, and every other text that looks like a key: t(a ? "x.y" : "x.z"), lists of keys. Not `x.${y}`. */
const areas = new Set(Object.keys(langs.english).map((k) => k.split('.')[0]));
const used = new Set<string>();
for (const f of files) {
  const text = fs.readFileSync(f, 'utf8');
  for (const m of text.matchAll(/\bt\(\s*["']([a-zA-Z][\w.]*)["']/g)) used.add(m[1]);
  for (const [, k] of text.matchAll(/["']([a-zA-Z]\w*(?:\.[\w-]+)+)["']/g)) if (areas.has(k.split('.')[0]) && !/\.(ya?ml|css|js)$/.test(k)) used.add(k);
}

describe('language files', () => {
  it('every settings page, arrangement and info widget has its name and description', () => {
    const keys = [...SETTING_CATEGORIES.map((c) => c.key).flatMap((k) => [k, `${k}.desc`]), ...ARRANGEMENTS.flatMap((a) => [`arr.${a}.name`, `arr.${a}.desc`]), ...INFO_WIDGETS.map((w) => `info.type.${w.type}`)];
    for (const name of ['english', 'german']) expect(keys.filter((k) => !langs[name][k]), name).toEqual([]);
  });
  it('every option of the clock is explained', () => {
    const clock = INFO_WIDGETS.find((w) => w.type === 'datetime')!;
    for (const name of ['english', 'german']) expect(infoOptions(clock).filter((k) => !langs[name][`info.opt.${k}`]), name).toEqual([]);
  });
  it('English and German have the same keys', () => {
    const en = Object.keys(langs.english).sort();
    const de = Object.keys(langs.german).sort();
    expect(de.filter((k) => !en.includes(k)), 'nur deutsch').toEqual([]);
    expect(en.filter((k) => !de.includes(k)), 'nur englisch').toEqual([]);
  });

  it('every text key used in the code exists in both languages', () => {
    const missing = (lang: string) => [...used].filter((k) => !(k in langs[lang])).sort();
    expect(missing('english'), 'fehlt in englisch').toEqual([]);
    expect(missing('german'), 'fehlt in deutsch').toEqual([]);
  });

  it('the built-in texts come from english.lang and german.lang', () => {
    expect(Object.keys(LANG_BUILTIN).sort()).toEqual(['english', 'german']);
    for (const name of ['english', 'german']) {
      const fromFile = fs.readFileSync(path.join(here, '../../..', `${name}.lang`), 'utf8');
      expect(LANG_BUILTIN[name], name).toBe(fromFile);
    }
  });
});
