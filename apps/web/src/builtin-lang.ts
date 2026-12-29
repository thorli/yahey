/* Built-in language files, embedded at build time from the .lang files in the repository root.
   A new language is added to the pattern below (example.lang is only a template and stays out). */
const files = import.meta.glob('../../../{english,german}.lang', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

/** Language name (file name without extension) -> content of the .lang file */
export const LANG_BUILTIN: Record<string, string> = Object.fromEntries(
  Object.entries(files).map(([path, text]) => [path.split('/').pop()!.replace(/\.lang$/, ''), text]),
);
