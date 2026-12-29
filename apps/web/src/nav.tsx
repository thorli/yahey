// Navigation between the areas: bar on the left (icon with label) or tabs at the top (switchable in the settings menu).
import { LayoutGrid, Settings2, Palette, History, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from './auth';
import { useT, useEditor } from './context';
import { IconButton } from './ui';

/* [key, text key, icon] */
export const NAV: Array<[string, string, LucideIcon]> = [
  ["dash", "nav.dashboard", LayoutGrid],
  ["design", "tab.design", Palette],
  ["set", "tab.global", Settings2],
  ["backups", "nav.backups", History],
];

/* Backups only exist with a server */
export function useNavEntries() {
  const server = useAuth().mode === "server";
  return NAV.filter(([k]) => k !== "backups" || server);
}

function useGo() {
  const { nav, setNav, setUi } = useEditor();
  return { nav, go: (k: string) => { setNav(k); setUi({ collapsed: false }); } };
}

/* Hides list and form so the main area gets the full width. Sits at the left edge of the main area's bar, the edge that moves.
   Under 900 px the panels open over that bar, so there the header shows the button instead (header = true). */
export function PanelsToggle({ header = false }: { header?: boolean }) {
  const t = useT();
  const { ui, setUi } = useEditor();
  return (
    <IconButton id={header ? "panels-toggle" : undefined} size="sm" className={header ? "shrink-0 min-[900px]:hidden" : "shrink-0 max-[899px]:hidden"} label={ui.collapsed ? t("header.panelsShow") : t("header.panelsHide")} aria-pressed={!ui.collapsed} onClick={() => setUi({ collapsed: !ui.collapsed })}>
      {ui.collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
    </IconButton>
  );
}

export function NavRail() {
  const t = useT();
  const { nav, go } = useGo();
  const entries = useNavEntries();
  return (
    <nav data-guide="nav" aria-label={t("nav.areas")} className="w-24 max-[639px]:w-14 shrink-0 border-r border-slate-800 bg-slate-950/40 flex flex-col items-center py-2 gap-1">
      {entries.map(([k, key, Icon]) => (
        <button key={k} type="button" data-guide={k === "backups" ? k : undefined} title={t(key)} aria-current={nav === k ? "page" : undefined} onClick={() => go(k)}
          className={`flex w-[5.5rem] max-[639px]:w-12 flex-col items-center gap-1 rounded-md px-0.5 py-1.5 text-center text-[0.8125rem] leading-tight transition-colors ${nav === k ? "bg-sky-500/15 text-sky-400" : "text-slate-400 hover:bg-slate-800 hover:text-slate-100"}`}>
          <Icon size={20} aria-hidden="true" />
          <span className="max-w-full hyphens-auto max-[639px]:sr-only">{t(key)}</span>
        </button>
      ))}
    </nav>
  );
}

export function NavTabs() {
  const t = useT();
  const { nav, go } = useGo();
  const entries = useNavEntries();
  return (
    <nav data-guide="nav" aria-label={t("nav.areas")} className="ml-1 inline-flex gap-0.5 rounded-[10px] border border-line-soft bg-sunken p-0.5">
      {entries.map(([k, key, Icon]) => (
        <button key={k} type="button" data-guide={k === "backups" ? k : undefined} title={t(key)} aria-current={nav === k ? "page" : undefined} onClick={() => go(k)}
          className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition-colors ${nav === k ? "bg-surface text-accent shadow-sm" : "text-muted hover:text-fg"}`}>
          <Icon size={16} aria-hidden="true" /> <span className="max-[1399px]:sr-only">{t(key)}</span>
        </button>
      ))}
    </nav>
  );
}
