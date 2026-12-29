// Main view of the editor: builds the state and provides it through the contexts.
import { useState, useEffect, useRef } from "react";
import { LangCtx, useEditorConfig, useLanguages, useLayout, EditorCtx } from './context';
import type { EditorCtxValue, Selection } from './context';
import type { YamlViewMode } from './yamlview';
import type { Trial } from './templates-ui';
import { useOwnTemplates } from './own-templates';
import { Header } from './header';
import { NavRail } from './nav';
import { ListColumn, ListResizer, DetailPanel, PanelResizer, areaOf } from './shell';
import { ConfirmProvider, cx } from './ui';
import { IconPickerProvider } from './icon-picker';
import { MainArea } from './mainarea';
import { ImportDialog } from './import-dialog';
import { CommandPalette } from './palette';
import { FIRST_PAGES, GuideView, useGuide } from './guide-ui';
import { useAuth } from './auth';
import { useCopied } from './clipboard';
import { BackupCompare, useBackups } from './backups-ui';
import { PublishDialog, SyncBanners, SyncGate, SyncProvider, useServerSync } from './sync';


/* ---------------------- App ---------------------- */

export default function HomepageConfigEditor() {
  const lang = useLanguages();
  const { mode, session } = useAuth();
  const server = mode === "server";
  const config = useEditorConfig(!server);
  const layout = useLayout();
  const { ui } = layout;

  const sync = useServerSync({ enabled: server, config, files: config.files, t: lang.t, session });
  const backups = useBackups({ enabled: server, t: lang.t, reloadLive: sync.reload });
  const own = useOwnTemplates({ enabled: server, t: lang.t });
  const syncRef = useRef(sync);
  syncRef.current = sync;
  /* Ctrl+S saves the draft immediately (without a server there is nothing to save, the browser remembers the state itself) */
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === "s") { ev.preventDefault(); if (syncRef.current.enabled) syncRef.current.saveDraft(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const [nav, setNav] = useState("dash");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [live, setLive] = useState("");
  /* Undo/redo: Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z. Also applies when typing in fields, because their
     own undo is unreliable in controlled React fields. Exceptions: dialogs and
     areas with data-native-undo (e.g. the paste field of the import). */
  const undoRedo = useRef<{ undo: () => void; redo: () => void }>({ undo: () => {}, redo: () => {} });
  undoRedo.current = {
    undo: () => { if (config.undo()) setLive(lang.t("action.undone")); },
    redo: () => { if (config.redo()) setLive(lang.t("action.redone")); },
  };
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
      const k = ev.key.toLowerCase();
      const isUndo = k === "z" && !ev.shiftKey;
      const isRedo = k === "y" || (k === "z" && ev.shiftKey);
      if (!isUndo && !isRedo) return;
      const target = ev.target as Element | null;
      if (target && target.closest && (target.closest("[data-native-undo]") || target.closest("[role=dialog]"))) {
        /* outside a text field the browser would undo typing in the form behind the dialog */
        if (!target.closest("input, textarea, [contenteditable], [data-native-undo]")) ev.preventDefault();
        return;
      }
      ev.preventDefault();
      (isUndo ? undoRedo.current.undo : undoRedo.current.redo)();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  /* Ctrl+K (Mac: Cmd+K) opens the command palette */
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => { if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
      ev.preventDefault();
      /* not over a dialog: it would change what lies underneath, or drop the text typed there */
      const inDialog = !!(ev.target as Element | null)?.closest?.("[role=dialog], [role=alertdialog]");
      setPaletteOpen((o) => !o && !inDialog);
    } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  /* The open page of each area; opening a page also goes to its area */
  const [cats, setCats] = useState(FIRST_PAGES);
  const guide = useGuide({ nav, setNav, pages: cats, setPages: setCats, ui, setUi: layout.setUi, server });
  const settingsCat = cats[nav] ?? null;
  const setSettingsCat = (id: string | null) => {
    const area = id ? areaOf(id) : nav;
    setCats((c) => ({ ...c, [area]: id })); setNav(area);
  };
  /* A template on trial ends as soon as its settings page is left, so nobody edits a look that is not theirs */
  const [trial, setTrial] = useState<Trial | null>(null);
  const trying = !!trial && nav === "design" && settingsCat === ("arrange" in trial ? "layout" : "templates");
  useEffect(() => { if (!trying) setTrial(null); }, [trying]);
  /* selected: { groupId, itemId } for an item, { groupId, itemId: null } for a group */
  const [selected, pickEntry] = useState<Selection | null>(null);
  const [infoSel, pickInfo] = useState<string | null>(null);
  /* One form at a time: picking an entry drops the info widget and the other way round */
  const setSelected = (s: Selection | null) => { pickEntry(s); if (s) pickInfo(null); };
  const setInfoSel = (id: string | null) => { pickInfo(id); if (id) pickEntry(null); };
  const [outFile, setOutFile] = useState("services.yaml");
  const [viewMode, setViewMode] = useState<YamlViewMode>("auto");
  const [importOpen, setImportOpen] = useState(false);
  const { copied, copy } = useCopied();
  useEffect(() => { setViewMode("auto"); }, [outFile]);

  const download = (text: string, name: string) => {
    const blob = new Blob([text], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const ctx: EditorCtxValue = {
    ...config, ...layout, ...lang, ...guide,
    undo: () => undoRedo.current.undo(), redo: () => undoRedo.current.redo(),
    paletteOpen, setPaletteOpen, nav, setNav, settingsCat, setSettingsCat, trial: trying ? trial : null, setTrial, infoSel, setInfoSel,
    selected, setSelected, outFile, setOutFile,
    viewMode, setViewMode, importOpen, setImportOpen, copy, download, copied, sync, backups, own,
  };

  return (
    <LangCtx.Provider value={{ t: lang.t, langName: lang.langName, langs: lang.langs }}>
      <EditorCtx.Provider value={ctx}>
        <ConfirmProvider>
        <IconPickerProvider>
        <SyncProvider value={sync}>
        <div data-guide="app" className="w-full h-dvh flex flex-col bg-slate-900 text-slate-100">
        <SyncGate>
          <Header />
          <SyncBanners />
          <div className="flex-1 flex min-h-0 relative">
            {ui.navMode !== "top" && <NavRail />}
            {/* Wide windows: list and detail sit in the row. Under 900 px they open as a panel over the preview, which keeps its width.
                Under 640 px (phones) the panel covers the preview and the two lie one above the other. */}
            {!ui.collapsed && (
              <aside aria-label={lang.t("ui.panels")} onKeyDown={(e) => {
                // only for the narrow overlay; keys from dialogs (portals) are not inside this element
                if (e.key !== "Escape" || !e.currentTarget.contains(e.target as Node) || !matchMedia("(max-width: 899px)").matches) return;
                layout.setUi({ collapsed: true });
                document.getElementById("panels-toggle")?.focus();
              }} className={cx("contents", "max-[899px]:absolute max-[899px]:inset-y-0 max-[899px]:z-30 max-[899px]:flex max-[899px]:max-w-full max-[899px]:border-r max-[899px]:border-line-soft max-[899px]:bg-surface max-[899px]:shadow-pop",
                "max-[639px]:inset-x-0 max-[639px]:flex-col max-[639px]:border-r-0",
                ui.navMode !== "top" && "max-[899px]:left-24 max-[639px]:left-14", "[&_[role=separator]]:max-[899px]:hidden")}>
                <ListColumn />
                <ListResizer />
                <DetailPanel />
                <PanelResizer />
              </aside>
            )}
            <main data-guide="main" className="flex min-h-0 min-w-0 flex-1">
              {nav === "backups" ? <BackupCompare /> : <MainArea />}
            </main>
          </div>
          {importOpen && <ImportDialog />}
          <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
          <GuideView />
          <div role="status" aria-live="polite" className="sr-only">{live}</div>
          <PublishDialog />
        </SyncGate>
        </div>
        </SyncProvider>
        </IconPickerProvider>
        </ConfirmProvider>
      </EditorCtx.Provider>
    </LangCtx.Provider>
  );
}
