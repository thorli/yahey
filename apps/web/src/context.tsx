// State of the editor: configuration, languages, window layout and the shared access to them.
import { useState, useEffect, useMemo, useRef, useCallback, useReducer, createContext, useContext } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import { buildAll, patchGroup, DEFAULT_CONFIG, History, changeSignature } from '@hpe/core';
import type { Config, Group, Settings } from '@hpe/core';
import { applyLang, currentLang, LANG_KEY, LANGS } from './static-t';
import type { useServerSync } from './sync';
import type { YamlViewMode } from './yamlview';
import type { useBackups } from './backups-ui';
import type { Trial } from './templates-ui';
import type { useOwnTemplates } from './own-templates';
import type { useGuide } from './guide-ui';


const STORAGE_KEY = "homepage-config-editor:v3";

export const UI_KEY = "homepage-config-editor:ui:v1";


/* Storage may at best be available. Errors are deliberately swallowed,
   the UI also works without a stored state. */
export const store = {
  async load<T = any>(key: string): Promise<T | null> {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; }
    catch (e) { return null; }
  },
  async save(key: string, value: unknown): Promise<boolean> {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { return false; }
  },
};


/* ==================================================================
   homepage config editor
   Checked against: gethomepage.dev/configs/{settings,services,bookmarks,
   info-widgets,custom-css-js} and widgets/info/{resources,search,
   openmeteo,datetime}. The preview is a replica.

   Language: all labels come from .lang files.
   english.lang and german.lang are built in (embedded from the files by the build, see builtin-lang.ts).
================================================================== */

/** Translation: key with optional placeholders {name} */
export type TFunc = (key: string, vars?: Record<string, unknown>) => string;

export interface LangEntry { meta: Record<string, string>; strings: Record<string, string> }
export type Langs = Record<string, LangEntry>;
export interface LangCtxValue { t: TFunc; langName: string; langs: Langs }

export const LangCtx = createContext<LangCtxValue | null>(null);

export const useT = (): TFunc => {
  const v = useContext(LangCtx);
  if (!v) throw new Error("useT needs a LangCtx.Provider");
  return v.t;
};


/* ---------------------- App ---------------------- */

/* ---------------------- State: configuration ---------------------- */

/** New state or a function that turns the old one into the new one */
export type CfgUpdate = Config | ((c: Config) => Config);

/* Hold, load and save the configuration and generate the derived files.
   Every change through setCfg goes into the history (undo/redo). Loading the stored state
   does not count. The history lives in memory only, what is stored is the current state. */
export function useEditorConfig(persist = true) {
  const cfgRef = useRef<Config>(DEFAULT_CONFIG);
  const [cfg, setCfgState] = useState<Config>(DEFAULT_CONFIG);
  const history = useRef(new History<Config>());
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [loaded, setLoaded] = useState(false);

  /* Replace the state without touching the history */
  const replace = useCallback((next: Config) => { cfgRef.current = next; setCfgState(next); }, []);

  useEffect(() => {
    if (!persist) return; // with a server its draft applies, not the browser storage
    (async () => {
      const saved = await store.load<Partial<Config>>(STORAGE_KEY);
      if (saved) replace({ ...DEFAULT_CONFIG, ...saved });
      setLoaded(true);
    })();
  }, [replace, persist]);

  useEffect(() => {
    if (!loaded || !persist) return;
    const id = setTimeout(() => store.save(STORAGE_KEY, cfg), 600);
    return () => clearTimeout(id);
  }, [cfg, loaded]);

  /* Several consecutive calls within one event each see the result of the previous one (cfgRef). */
  const setCfg = useCallback((update: CfgUpdate) => {
    const prev = cfgRef.current;
    const next = typeof update === "function" ? update(prev) : update;
    if (next === prev) return;
    history.current.record(prev, changeSignature(prev as any, next as any));
    replace(next);
    bump();
  }, [replace]);

  const undo = useCallback(() => {
    const prev = history.current.undo(cfgRef.current);
    if (prev === undefined) return false;
    replace(prev); bump(); return true;
  }, [replace]);
  const redo = useCallback(() => {
    const next = history.current.redo(cfgRef.current);
    if (next === undefined) return false;
    replace(next); bump(); return true;
  }, [replace]);

  /* Load a new state (e.g. from the server): history starts over */
  const load = useCallback((next: Config) => { history.current = new History<Config>(); replace(next); bump(); }, [replace]);
  /* Change only accompanying data (raw, snap) without a history entry */

  const api = useMemo(() => {
    const setGroups = (fn: (groups: Group[]) => Group[]) => setCfg((c) => ({ ...c, groups: fn(c.groups) }));
    return {
      setCfg,
      setSettings: (patch: Partial<Settings>) => setCfg((c) => ({ ...c, settings: { ...c.settings, ...patch } })),
      setGroups,
      patchGroup: (gid: string, patch: Record<string, unknown>) => setGroups((gs) => patchGroup(gs, gid, patch as Partial<Group>)),
      patchItem: (gid: string, iid: string, patch: Record<string, unknown>) => setGroups((gs) => gs.map((g) => (g.id !== gid ? g
        : { ...g, items: (g.items as Array<{ id: string }>).map((it) => (it.id === iid ? { ...it, ...patch } : it)) } as Group))),
      reset: () => setCfg(DEFAULT_CONFIG),
    };
  }, [setCfg]);

  const files = useMemo(() => buildAll(cfg), [cfg]);
  return { cfg, cfgRef, files, load, ...api, undo, redo, canUndo: history.current.canUndo, canRedo: history.current.canRedo };
}


/* ---------------------- State: languages ---------------------- */

export function useLanguages() {
  const [langName, setName] = useState(currentLang);
  /* saved only when chosen: until then the language follows the browser */
  const setLangName = useCallback((name: string) => { void store.save(LANG_KEY, { current: name }); applyLang(name); setName(name); }, []);

  const t = useMemo<TFunc>(() => (key, vars) => {
    let out = LANGS[langName]?.strings[key] || LANGS.english?.strings[key] || key;
    if (vars) Object.entries(vars).forEach(([k, v]) => { out = out.split(`{${k}}`).join(String(v)); });
    return out;
  }, [langName]);

  return { langs: LANGS, langName, setLangName, t };
}


/* ---------------------- State: window layout ---------------------- */

export interface UiState {
  panelRem: number;
  /** Width of the list column in rem, null = automatic */
  listRem: number | null;
  collapsed: boolean;
  mainView: string;
  split: boolean;
  navMode: string;
  /** the tour was started once, so the empty form no longer offers it */
  tourSeen: boolean;
}

export function useLayout() {
  const [ui, setUiState] = useState<UiState>({ panelRem: 28, listRem: null, collapsed: typeof matchMedia === "function" && matchMedia("(max-width: 899px)").matches, mainView: "preview", split: false, navMode: "top", tourSeen: false });
  const [loaded, setLoaded] = useState(false);
  const setUi = (patch: Partial<UiState>) => setUiState((u) => ({ ...u, ...patch }));

  useEffect(() => {
    (async () => {
      const saved = await store.load<Partial<UiState>>(UI_KEY);
      if (saved) setUiState((u) => ({ ...u, ...saved }));
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const id = setTimeout(() => store.save(UI_KEY, ui), 400);
    return () => clearTimeout(id);
  }, [ui, loaded]);

  /* Ctrl + B collapses and expands the toolbar. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "b" || e.key === "B")) {
        e.preventDefault();
        if ((e.target as Element | null)?.closest?.("[role=dialog], [role=alertdialog]")) return; // what lies underneath stays as it is
        setUiState((u) => ({ ...u, collapsed: !u.collapsed }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* Dragging the divider between detail panel and main area. The width is stored in rem,
     so that it grows along with the UI scaling. */
  const startDrag = (e: ReactMouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = ui.panelRem;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const onMove = (ev: MouseEvent) => setUi({ panelRem: Math.min(60, Math.max(22, startW + (ev.clientX - startX) / rem)) });
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      document.body.style.userSelect = "";
    };
    document.body.style.userSelect = "none";
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  };

  return { ui, setUi, startDrag };
}


/* ---------------------- Shared access ---------------------- */

/** Selection in the list: item (itemId set) or group (itemId null) */
export interface Selection { groupId: string; itemId: string | null }

/** Everything the UI reaches through the editor context */
export type EditorCtxValue = Omit<ReturnType<typeof useEditorConfig>, "undo" | "redo">
  & ReturnType<typeof useLayout>
  & ReturnType<typeof useLanguages>
  & ReturnType<typeof useGuide>
  & {
    undo: () => void;
    redo: () => void;
    paletteOpen: boolean; setPaletteOpen: (open: boolean | ((o: boolean) => boolean)) => void;
    nav: string; setNav: (nav: string) => void;
    settingsCat: string | null; setSettingsCat: (c: string | null) => void;
    trial: Trial | null; setTrial: (t: Trial | null) => void;
    infoSel: string | null; setInfoSel: (id: string | null) => void;
    selected: Selection | null; setSelected: (s: Selection | null) => void;
    outFile: string; setOutFile: (f: string) => void;
    viewMode: YamlViewMode; setViewMode: (m: YamlViewMode) => void;
    importOpen: boolean; setImportOpen: (open: boolean) => void;
    copy: (text: string, which: string) => Promise<void>;
    download: (text: string, name: string) => void;
    copied: string;
    sync: ReturnType<typeof useServerSync>;
    backups: ReturnType<typeof useBackups>;
    own: ReturnType<typeof useOwnTemplates>;
  };

export const EditorCtx = createContext<EditorCtxValue | null>(null);

export const useEditor = (): EditorCtxValue => {
  const v = useContext(EditorCtx);
  if (!v) throw new Error("useEditor needs an EditorCtx.Provider");
  return v;
};

