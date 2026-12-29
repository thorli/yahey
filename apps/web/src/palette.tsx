// Command palette (Ctrl+K): items, groups, settings, info widgets and commands in one place.
import React, { useEffect, useMemo, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import type { LucideIcon } from "lucide-react";
import { Search, Undo2, Redo2, Plus, Upload, RotateCcw, Sun, Moon, Monitor, PanelLeft, Palette, ArrowRight, Boxes, LayoutGrid, ListChecks, Settings2, Gauge, Route, Tags } from "lucide-react";
import { useT, useEditor } from './context';
import { useNavEntries } from './nav';
import { useOpenCheck } from './findings';
import { useSync } from './sync';
import { areaTitle, useSettingCategories } from './shell';
import { useBoardActions } from './board-actions';
import { AREA_BAR, Kbd, cx } from './ui';
import { setScale, setTheme } from './theme';

const norm = (s: unknown) => String(s || "").toLowerCase();

interface Command { cat: string; label: string; run: () => void; icon?: LucideIcon; hint?: string; extra?: string }
type CommandOptions = Partial<Pick<Command, "icon" | "hint" | "extra">>;

function useCommands(close: () => void): Command[] {
  const t = useT();
  const { addGroup, startOver } = useBoardActions();
  const sync = useSync();
  const server = !!sync?.enabled;
  const navEntries = useNavEntries();
  const categories = useSettingCategories();
  const { cfg, setSelected, nav, setNav, setSettingsCat, setInfoSel, setImportOpen, ui, setUi, undo, redo, canUndo, canRedo, showGuide } = useEditor();
  const openCheck = useOpenCheck();

  return useMemo(() => {
    const go = (nav: string) => { setNav(nav); setUi({ collapsed: false }); };
    const out: Command[] = [];
    const add = (cat: string, label: string, run: () => void | Promise<void>, opts: CommandOptions = {}) => out.push({ cat, label, run: () => { close(); run(); }, ...opts });

    /* Befehle */
    add("commands", t("cmd.newServiceGroup"), () => {
      const g = addGroup("service"); go("dash"); setSelected({ groupId: g.id, itemId: null });
    }, { icon: Plus });
    add("commands", t("cmd.newBookmarkGroup"), () => {
      const g = addGroup("bookmark"); go("dash"); setSelected({ groupId: g.id, itemId: null });
    }, { icon: Plus });
    if (canUndo) add("commands", t("cmd.undo"), undo, { icon: Undo2 });
    if (canRedo) add("commands", t("cmd.redo"), redo, { icon: Redo2 });
    add("commands", t("cmd.import"), () => setImportOpen(true), { icon: Upload });
    add("commands", server ? t("sync.reload") : t("cmd.reset"), startOver, { icon: RotateCcw });
    navEntries.forEach(([k, key, Icon]) => add("commands", t("cmd.goTo", { area: t(key) }), () => go(k), { icon: Icon }));
    add("commands", t("cmd.goTo", { area: t("nav.check") }), openCheck, { icon: ListChecks });
    add("commands", t("guide.overview"), () => showGuide({ mode: "overview" }), { icon: Tags });
    add("commands", t("guide.startTour"), () => showGuide({ mode: "tour", step: 0 }), { icon: Route });
    add("commands", t("cmd.themeLight"), () => setTheme("light"), { icon: Sun });
    add("commands", t("cmd.themeDark"), () => setTheme("dark"), { icon: Moon });
    add("commands", t("cmd.themeSystem"), () => setTheme("system"), { icon: Monitor });
    add("commands", t("cmd.sizeSmall"), () => setScale("small"), { icon: Settings2 });
    add("commands", t("cmd.sizeNormal"), () => setScale("normal"), { icon: Settings2 });
    add("commands", t("cmd.sizeLarge"), () => setScale("large"), { icon: Settings2 });
    add("commands", t("cmd.navMode"), () => setUi({ navMode: ui.navMode === "top" ? "rail" : "top" }), { icon: PanelLeft });

    /* Groups and items */
    cfg.groups.forEach((g) => {
      add("groups", g.name || t("item.unnamed"), () => { go("dash"); setSelected({ groupId: g.id, itemId: null }); },
        { icon: LayoutGrid, hint: t("detail.groupIn", { count: g.items.length }) });
      g.items.forEach((it) => add("entries", it.name || t("item.unnamed"), () => { go("dash"); setSelected({ groupId: g.id, itemId: it.id }); },
        { icon: Boxes, hint: g.name, extra: [it.href, it.description, it.icon, "container" in it ? it.container : ""].filter(Boolean).join(" ") }));
    });

    /* Settings and info widgets */
    categories.forEach(({ id, key, area }) => add("settings", t(key), () => { setSettingsCat(id); setUi({ collapsed: false }); }, { icon: area === "design" ? Palette : Settings2, hint: t(areaTitle(area)) }));
    cfg.infoWidgets.forEach((w) => add("info", w.type, () => { go("dash"); setInfoSel(w.id); }, { icon: Gauge, hint: t("tab.info") }));
    return out;
  }, [t, cfg.groups, cfg.infoWidgets, nav, ui.navMode, canUndo, canRedo]);
}

const CATS = ["commands", "entries", "groups", "settings", "info"];

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT();
  const close = () => onOpenChange(false);
  const all = useCommands(close);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement | null>(null);

  useEffect(() => { if (open) { setQuery(""); setActive(0); } }, [open]);

  const results = useMemo(() => {
    const q = norm(query).trim();
    const scored = all.map((c) => {
      if (!q) return { c, s: c.cat === "commands" ? 0 : 1 };
      const l = norm(c.label); const hay = `${l} ${norm(c.hint)} ${norm(c.extra)}`;
      if (!hay.includes(q)) return null;
      return { c, s: l.startsWith(q) ? 0 : l.includes(q) ? 1 : 2 };
    }).filter((x): x is { c: Command; s: number } => x !== null);
    // first matches at the start of a word, then sorted by category, otherwise stable order
    scored.sort((a, b) => a.s - b.s || CATS.indexOf(a.c.cat) - CATS.indexOf(b.c.cat));
    return scored.map((x) => x.c).slice(0, 60);
  }, [all, query]);

  useEffect(() => { setActive((a) => Math.min(a, Math.max(results.length - 1, 0))); }, [results.length]);
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [active, results]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Home") { e.preventDefault(); setActive(0); }
    else if (e.key === "End") { e.preventDefault(); setActive(results.length - 1); }
    else if (e.key === "Enter") { e.preventDefault(); results[active]?.run(); }
  };

  let lastCat: string | null = null;
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-[rgb(var(--scrim))]" />
        <DialogPrimitive.Content aria-describedby={undefined}
          className="fixed left-1/2 top-[12vh] z-50 w-[94vw] max-w-2xl -translate-x-1/2 overflow-hidden rounded-xl border border-line-soft bg-surface shadow-pop">
          <DialogPrimitive.Title className="sr-only">{t("palette.open")}</DialogPrimitive.Title>
          <div className="flex items-center gap-2 border-b border-line-soft px-4">
            <Search size={18} className="shrink-0 text-muted" aria-hidden="true" />
            <input autoFocus role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list"
              aria-activedescendant={results[active] ? `palette-opt-${active}` : undefined}
              value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onKey}
              placeholder={t("palette.placeholder")} aria-label={t("palette.open")}
              className="h-12 flex-1 bg-transparent text-base text-fg outline-none placeholder:text-faint" />
            <Kbd>Esc</Kbd>
          </div>
          <ul id="palette-list" role="listbox" ref={listRef} className="max-h-[55vh] overflow-y-auto p-2">
            {!results.length && <li className="px-3 py-6 text-center text-sm text-muted" role="presentation">{t("palette.empty")}</li>}
            {results.map((r, i) => {
              const head = r.cat !== lastCat; lastCat = r.cat;
              const Icon = r.icon || ArrowRight;
              return (
                <React.Fragment key={`${r.cat}-${i}`}>
                  {head && <li role="presentation" className={cx(AREA_BAR, "my-1 rounded-md")}>{t(`palette.cat.${r.cat}`)}</li>}
                  <li id={`palette-opt-${i}`} role="option" aria-selected={i === active} onMouseMove={() => setActive(i)} onClick={() => r.run()}
                    className={`flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm ${i === active ? "bg-accent/15 text-fg" : "text-fg-2"}`}>
                    <Icon size={16} className="shrink-0 text-muted" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{r.label}</span>
                    {r.hint && <span className="shrink-0 truncate text-xs text-muted">{r.hint}</span>}
                  </li>
                </React.Fragment>
              );
            })}
          </ul>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
