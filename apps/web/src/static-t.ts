import { parseLang } from "@hpe/core";
import { LANG_BUILTIN } from "./builtin-lang";

/* ----------------------------------------------------------------- Texte
   For what appears before or outside the editor. The language is the one chosen in the editor, otherwise the browser's. */

/** The languages are the built-in files only; a new one is added as a file (see example.lang) */
export const LANGS = Object.fromEntries(Object.entries(LANG_BUILTIN).map(([name, text]) => [name, parseLang(text)]));
export const LANG_KEY = "homepage-config-editor:lang:v1";
export function currentLang(): string {
  try {
    const saved = JSON.parse(localStorage.getItem(LANG_KEY) || "null");
    if (saved?.current && LANGS[saved.current]) return saved.current;
  } catch { /* carry on without a stored language */ }
  return navigator.language?.toLowerCase().startsWith("de") ? "german" : "english";
}
/** Screen readers choose the pronunciation by it */
export const applyLang = (name = currentLang()) => { document.documentElement.lang = (LANGS[name]?.meta.code || name).toLowerCase(); };
export function t(key: string, vars?: Record<string, string | number>): string {
  let out = LANGS[currentLang()]?.strings[key] ?? LANGS.english?.strings[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v));
  return out;
}

