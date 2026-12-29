// Split off from Editor.tsx (stage 3.0), behavior unchanged.
import React from "react";
import { Bell, BookOpen, Bookmark, Bug, Check, CircleArrowUp, CircleHelp, Container, Copy, NotebookText, Route, Sparkles, Tags, Package, Puzzle, Server, Languages, LogOut, KeyRound, Monitor, Moon, PanelLeft, PanelTop, Plug, X, Search, Settings, Sun, Undo2, Redo2, User, Wrench } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Brand, Button, IconButton, Kbd, MenuItem, MenuLabel, MenuRule, Pill, Popover, Segmented, TextInput, cx } from './ui';
import { useCopied } from './clipboard';
import { setScale, setTheme, setTone, useAppearance } from './theme';
import { setSeasonal, useLogo, useSeasonal } from './season';
import { getConnectionStatus } from './api';
import { NavTabs, PanelsToggle } from './nav';
import { useAuth } from './auth';
import { useT, useEditor } from './context';
import { SyncControls, useLeave } from './sync';
import { UserDialog } from './backups-ui';
import { useDebug } from './debug';
import { tourSteps } from './guide-ui';
import { ReleaseDialog, releaseNote, upToDate, useReleaseCheck, useReleaseNews } from './release-ui';
import { CatalogDialog, loadCatalog, useCatalog, useCatalogFailed } from './catalog-ui';


/* Flags as SVG. Windows has no flags in its emoji font,
   so the emoji of the language file is not drawn, its ISO code is
   looked up instead. Unknown codes get a neutral sign. */
const FLAG_SVG: Record<string, Array<[string, number]>> = {
  DE: [["#000", 0], ["#d00", 1], ["#ffce00", 2]],
  AT: [["#ed2939", 0], ["#fff", 1], ["#ed2939", 2]],
  NL: [["#ae1c28", 0], ["#fff", 1], ["#21468b", 2]],
  HU: [["#cd2a3e", 0], ["#fff", 1], ["#436f4d", 2]],
  RU: [["#fff", 0], ["#0039a6", 1], ["#d52b1e", 2]],
};

function Flag({ code }: { code?: string }) {
  const c = String(code || "").toUpperCase();
  const w = 18, h = 12;
  const stripes = FLAG_SVG[c];
  const box = { width: w, height: h, borderRadius: 2, flexShrink: 0, display: "block" };
  if (stripes) {
    return (
      <svg style={box} viewBox="0 0 3 2" preserveAspectRatio="none" aria-hidden="true">
        {stripes.map(([fill, i]) => <rect key={i} x="0" y={i * (2 / 3)} width="3" height={2 / 3} fill={fill} />)}
      </svg>
    );
  }
  if (c === "GB" || c === "EN" || c === "UK") {
    return (
      <svg style={box} viewBox="0 0 60 40" aria-hidden="true">
        <rect width="60" height="40" fill="#012169" />
        <path d="M0 0l60 40M60 0L0 40" stroke="#fff" strokeWidth="8" />
        <path d="M0 0l60 40M60 0L0 40" stroke="#c8102e" strokeWidth="4" />
        <path d="M30 0v40M0 20h60" stroke="#fff" strokeWidth="13" />
        <path d="M30 0v40M0 20h60" stroke="#c8102e" strokeWidth="8" />
      </svg>
    );
  }
  if (c === "US") {
    return (
      <svg style={box} viewBox="0 0 60 40" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => <rect key={i} y={i * 5.7} width="60" height="5.7" fill={i % 2 ? "#fff" : "#b22234"} />)}
        <rect width="26" height="20" fill="#3c3b6e" />
      </svg>
    );
  }
  if (c === "FR" || c === "IT" || c === "IE" || c === "BE" || c === "RO") {
    const cols = ({ FR: ["#002395", "#fff", "#ed2939"], IT: ["#009246", "#fff", "#ce2b37"], IE: ["#169b62", "#fff", "#ff883e"], BE: ["#000", "#fdda24", "#ef3340"], RO: ["#002b7f", "#fcd116", "#ce1126"] } as Record<string, string[]>)[c];
    return (
      <svg style={box} viewBox="0 0 3 2" preserveAspectRatio="none" aria-hidden="true">
        {cols.map((f, i) => <rect key={i} x={i} y="0" width="1" height="2" fill={f} />)}
      </svg>
    );
  }
  return (
    <span style={{ ...box, background: "#334155", color: "#cbd5e1", fontSize: 8, lineHeight: `${h}px`, textAlign: "center", fontWeight: 600 }}>
      {c.slice(0, 2) || "?"}
    </span>
  );
}


/* ---------------------- Kopfzeile ---------------------- */

/* The homepage documentation: text key (the line below it is the key plus ".desc"), address, icon */
const DOCS: Array<[string, string, LucideIcon]> = [
  ["help.docs.config", "https://gethomepage.dev/configs/", BookOpen],
  ["help.docs.services", "https://gethomepage.dev/configs/services/", Server],
  ["help.docs.bookmarks", "https://gethomepage.dev/configs/bookmarks/", Bookmark],
  ["help.docs.widgets", "https://gethomepage.dev/widgets/", Puzzle],
  ["help.docs.settings", "https://gethomepage.dev/configs/settings/", Settings],
  ["help.docs.docker", "https://gethomepage.dev/configs/docker/", Container],
];

function HelpMenu() {
  const t = useT();
  const { version, mode, session } = useAuth();
  const { copied, copy } = useCopied();
  const [catalogOpen, setCatalogOpen] = React.useState(false);
  const catalog = useCatalog();
  React.useEffect(() => { if (mode === "server") loadCatalog(); }, [mode, session]); // again after signing in again: it may have failed before
  const catalogFailed = useCatalogFailed();
  const catalogRef = (catalog?.overlay?.ref ?? catalog?.builtIn ?? "").replace(/^v/, "");
  const pre = version.includes("-") ? version.split("-")[1].split(".")[0] : "";
  const logo = useLogo();
  const { showGuide, sync } = useEditor();
  const helpRef = React.useRef<HTMLButtonElement>(null);
  const { since, markRead } = useReleaseNews(version);
  const check = useReleaseCheck(version);
  const note = releaseNote(check.latest, check.closed, since, check.view);
  const NoteIcon = note === "available" ? CircleArrowUp : note === "ask" ? Bell : Sparkles;
  const noteText = note === "available" ? t("release.available", { version: check.latest }) : note === "news" ? t("release.new", { version }) : note === "ask" ? t("release.ask") : "";
  /* The line in the menu tells more than the note: also what was hidden, failed or switched off */
  const releaseLine = check.latest ? [t("release.availableLong", { version: check.latest }), t("release.availableMenu")]
    : [note ? noteText : t("help.releases"), note === "ask" ? t("release.auto") : note === "news" ? t("release.menu")
      : check.view?.failed ? t("release.checkFailed") : check.view?.autoCheck === false ? t("release.off") : upToDate(version, check.view) ? t("release.upToDate") : t("release.menu")];
  /* since: kept from the moment of opening, the note itself is then read */
  const [notes, setNotes] = React.useState<{ open: boolean; since: string | null }>({ open: false, since: null });
  /* What opens from the menu takes the focus, so the menu must not hand it back to its button */
  const leaving = React.useRef(false);
  const openNotes = () => { setNotes({ open: true, since }); markRead(); };
  return (
    <div className="help-box flex items-center gap-2">
    <Popover align="start" className="w-80 !p-0" onCloseAutoFocus={(e) => { if (leaving.current) e.preventDefault(); leaving.current = false; }} trigger={(
      <IconButton ref={helpRef} data-guide="help" size="sm" label={note ? `${t("header.help")}, ${noteText}` : t("header.help")} className="relative shrink-0">
        <CircleHelp size={18} />{note && <span className="news-dot absolute right-1 top-1 h-2 w-2 rounded-full bg-accent-strong" aria-hidden="true" />}
      </IconButton>
    )}>{(shut) => { const close = () => { leaving.current = true; shut(); }; return <>
      <div className="flex items-center gap-3 border-b border-line-soft px-3.5 py-3">
        <img src={logo} alt="" width={36} height={36} className="h-9 w-9 shrink-0 rounded-lg" />
        <div className="min-w-0">
          <div className="font-medium text-fg">YAHEY!</div>
          {version && <div className="flex items-center gap-1.5 whitespace-nowrap text-xs text-muted">{t("help.version", { version })}{pre && <Pill>{pre}</Pill>}</div>}
        </div>
        {version && (
          <button type="button" onClick={() => copy(version)} aria-label={t("help.copyVersion")} title={t("help.copyVersion")} className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-sunken hover:text-fg">
            {copied ? <Check size={16} className="text-success" aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}<span className="sr-only" role="status">{copied ? t("help.copied") : ""}</span>
          </button>
        )}
      </div>
      <div className="border-b border-line-soft p-1.5">
        <MenuItem onClick={() => { close(); showGuide({ mode: "overview" }); }} className="items-start">
          <Tags size={16} className="mt-0.5 shrink-0 text-faint" aria-hidden="true" />
          <span className="min-w-0"><span className="block">{t("guide.overview")}</span><span className="block text-xs text-muted">{t("guide.overview.menu")}</span></span>
        </MenuItem>
        <MenuItem onClick={() => { close(); showGuide({ mode: "tour", step: 0 }); }} className="items-start">
          <Route size={16} className="mt-0.5 shrink-0 text-faint" aria-hidden="true" />
          <span className="min-w-0"><span className="block">{t("guide.startTour")}</span><span className="block text-xs text-muted">{t("guide.startTour.menu", { count: tourSteps(sync.enabled).length })}</span></span>
        </MenuItem>
        <MenuItem onClick={() => { close(); openNotes(); }} className={cx("items-start", note && "bg-accent/15")}>
          {note ? <NoteIcon size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" /> : <NotebookText size={16} className="mt-0.5 shrink-0 text-faint" aria-hidden="true" />}
          <span className="min-w-0"><span className={cx("block", note && "font-medium")}>{releaseLine[0]}</span><span className="block text-xs text-muted">{releaseLine[1]}</span></span>
        </MenuItem>
      </div>
      {!catalog && catalogFailed && (
        <div className="border-b border-line-soft p-1.5">
          <MenuItem onClick={loadCatalog} className="items-start">
            <Package size={16} className="mt-0.5 shrink-0 text-faint" aria-hidden="true" />
            <span className="min-w-0"><span className="block">{t("catalog.title")}</span><span role="alert" className="block text-xs text-danger">{t("catalog.loadFailed")}</span></span>
          </MenuItem>
        </div>
      )}
      {catalog && (
        <div className="border-b border-line-soft p-1.5">
          <MenuItem onClick={() => setCatalogOpen(true)} className="items-start">
            <Package size={16} className="mt-0.5 shrink-0 text-faint" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center justify-between gap-x-2">{t("catalog.title")}{catalog.updateAvailable && <Pill tone="success">{t("catalog.menuNew", { version: (catalog.latest?.ref ?? "").replace(/^v/, "") })}</Pill>}</span>
              <span className="block text-xs text-muted">{t("catalog.basedOn", { version: catalogRef })}</span>
            </span>
          </MenuItem>
        </div>
      )}
      <div className="p-1.5">
        <div className="px-2.5 pb-1 pt-2 text-xs font-medium text-muted">{t("help.docsHead")}</div>
        {DOCS.map(([key, url, Icon]) => (
          <MenuItem key={key} href={url} className="items-start">
            <Icon size={16} className="mt-0.5 shrink-0 text-faint" aria-hidden="true" />
            <span className="min-w-0"><span className="block">{t(key)}</span><span className="block text-xs text-muted">{t(`${key}.desc`)}</span></span>
          </MenuItem>
        ))}
      </div>
    </>; }}</Popover>
    <span role="status" className="sr-only">{noteText}</span>
    {note && (
      <button type="button" onClick={openNotes} aria-haspopup="dialog" title={noteText}
        className="news-pill inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-accent/50 px-2 text-[0.8125rem] font-medium text-accent hover:border-accent hover:bg-accent/15">
        <NoteIcon size={15} aria-hidden="true" /><span className="news-text">{noteText}</span>
      </button>
    )}
    <CatalogDialog open={catalogOpen} onOpenChange={setCatalogOpen} />
    <ReleaseDialog {...notes} version={version} check={check} onOpenChange={(open) => setNotes((n) => ({ ...n, open }))} onCloseAutoFocus={(e) => { e.preventDefault(); helpRef.current?.focus(); }} />
    </div>
  );
}

function SettingsMenu() {
  const t = useT();
  const { mode, openSetup } = useAuth();
  const leave = useLeave();
  const { theme, tone, scale } = useAppearance();
  const { langs, langName, setLangName, ui, setUi } = useEditor();
  const seasonal = useSeasonal();
  return (
    <Popover className="w-80" trigger={<IconButton data-guide="settings" size="sm" label={t("header.settings")}><Settings size={18} /></IconButton>}>
      <MenuLabel>{t("settings.theme")}</MenuLabel>
      <div className="px-2.5 pb-2">
        <Segmented label={t("settings.theme")} value={theme} onChange={setTheme} options={[
          { value: "system", text: <Monitor size={14} />, title: t("settings.themeSystem") },
          { value: "light", text: <Sun size={14} />, title: t("settings.themeLight") },
          { value: "dark", text: <Moon size={14} />, title: t("settings.themeDark") },
        ]} />
      </div>
      <MenuLabel>{t("settings.tone")}</MenuLabel>
      <div className="px-2.5 pb-2">
        <Segmented label={t("settings.tone")} value={tone} onChange={setTone} options={[
          { value: "stone", text: <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-full border border-line" style={{ background: "#e1dfdb" }} />{t("settings.toneStone")}</span>, title: t("settings.toneStoneTitle") },
          { value: "paper", text: <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-full border border-line" style={{ background: "#e7e0d1" }} />{t("settings.tonePaper")}</span>, title: t("settings.tonePaperTitle") },
          { value: "sage", text: <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-full border border-line" style={{ background: "#dee4da" }} />{t("settings.toneSage")}</span>, title: t("settings.toneSageTitle") },
        ]} />
      </div>
      <MenuLabel>{t("settings.scale")}</MenuLabel>
      <div className="px-2.5 pb-2">
        <Segmented label={t("settings.scale")} value={scale} onChange={setScale} options={[
          { value: "small", text: <span className="text-xs">A</span>, title: t("settings.scaleSmall") },
          { value: "normal", text: <span className="text-sm">A</span>, title: t("settings.scaleNormal") },
          { value: "large", text: <span className="text-base font-semibold">A</span>, title: t("settings.scaleLarge") },
        ]} />
      </div>
      <MenuLabel>{t("settings.nav")}</MenuLabel>
      <div className="px-2.5 pb-2">
        <Segmented label={t("settings.nav")} value={ui.navMode} onChange={(v) => setUi({ navMode: v })} options={[
          { value: "rail", text: <span className="flex items-center gap-1.5"><PanelLeft size={14} aria-hidden="true" />{t("settings.navRail")}</span>, title: t("nav.mode") },
          { value: "top", text: <span className="flex items-center gap-1.5"><PanelTop size={14} aria-hidden="true" />{t("settings.navTop")}</span>, title: t("nav.mode") },
        ]} />
      </div>
      <MenuLabel>{t("settings.season")}</MenuLabel>
      <div className="px-2.5 pb-2">
        <Segmented label={t("settings.season")} value={seasonal ? "on" : "off"} onChange={(v) => setSeasonal(v === "on")} options={[
          { value: "on", text: t("settings.seasonOn"), title: t("settings.seasonOnTitle") },
          { value: "off", text: t("settings.seasonOff"), title: t("settings.seasonOffTitle") },
        ]} />
      </div>
      <MenuLabel>{t("settings.language")}</MenuLabel>
      <div className="flex items-center gap-2 px-2.5 pb-2">
        <Languages size={14} className="text-muted" aria-hidden="true" />
        <Flag code={(langs[langName] && langs[langName].meta.code) || langName} />
        <select aria-label={t("settings.language")} value={langName}
          onChange={(e) => setLangName(e.target.value)}
          className="h-8 min-w-0 flex-1 rounded-md border border-line bg-sunken px-2 text-sm text-fg outline-none focus:border-accent">
          {Object.entries(langs).map(([name, l]) => (
            <option key={name} value={name}>{(l.meta.code || name.toUpperCase()) + " · " + (l.meta.name || name)}</option>
          ))}
        </select>
      </div>
      {mode === "server" && <><MenuRule /><MenuItem onClick={() => leave(() => openSetup())}><Wrench size={16} aria-hidden="true" />{t("wizard.title")}</MenuItem></>}
    </Popover>
  );
}

/** Plug: green if the config folder is reachable, red on a problem. Click opens the basic setup. */
function ConnectionButton() {
  const t = useT();
  const auth = useAuth();
  const leave = useLeave();
  const [state, setState] = React.useState("checking");
  React.useEffect(() => {
    let alive = true;
    const check = () => document.hidden ? undefined : getConnectionStatus().then((s) => alive && setState(s.ok ? "ok" : "bad")).catch(() => alive && setState("bad"));
    check();
    const id = setInterval(check, 60000);
    window.addEventListener("focus", check);
    return () => { alive = false; clearInterval(id); window.removeEventListener("focus", check); };
  }, []);
  const label = t(state === "ok" ? "conn.ok" : state === "bad" ? "conn.bad" : "conn.checking");
  return (
    <IconButton data-guide="connection" size="sm" label={label} title={label} onClick={() => leave(() => auth.openSetup())}
      className={cx(state === "ok" && "!text-success", state === "bad" && "!text-danger")}>
      <span className="relative inline-flex">
        <Plug size={18} />
        {state !== "checking" && (
          <span aria-hidden="true" className="absolute -bottom-1 -right-1.5 flex h-3 w-3 items-center justify-center rounded-full bg-surface ring-1 ring-current">
            {state === "ok" ? <Check size={8} strokeWidth={4} /> : <X size={8} strokeWidth={4} />}
          </span>
        )}
      </span>
    </IconButton>
  );
}

function AccountMenu() {
  const t = useT();
  const auth = useAuth();
  const leave = useLeave();
  const [dialog, setDialog] = React.useState(false);
  return (
    <>
      <UserDialog open={dialog} onOpenChange={setDialog} />
      <Popover className="w-72" trigger={
        <button type="button" aria-label={t("user.open")} title={t("auth.signedInAs", { name: auth.user?.name })}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-transparent px-2 text-sm text-fg-2 hover:bg-sunken hover:text-fg">
          <User size={18} aria-hidden="true" /><span className="hidden max-w-[8rem] truncate min-[1700px]:inline">{auth.user?.name}</span>
        </button>}>
        {(close) => (
          <>
            <MenuLabel>{t("auth.signedInAs", { name: auth.user?.name })}</MenuLabel>
            <MenuItem onClick={() => { close(); setDialog(true); }}><KeyRound size={16} aria-hidden="true" />{t("account.change")}</MenuItem>
            <MenuRule />
            <MenuItem onClick={() => { close(); void leave(auth.logout); }}><LogOut size={16} aria-hidden="true" />{t("auth.logout")}</MenuItem>
          </>
        )}
      </Popover>
    </>
  );
}

/* Hint that debug mode is on; only visible then, a click turns it off (like Alt+Shift+D) */
function DebugBadge() {
  const t = useT();
  const debug = useDebug();
  if (!debug.on) return null;
  return (
    <button type="button" onClick={debug.toggle} title={t("debug.hint")} aria-label={t("debug.hint")}
      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-warn/55 bg-warn/15 px-2.5 text-sm font-semibold text-warn transition-colors hover:bg-warn/25">
      <Bug size={16} aria-hidden="true" /><span>{t("debug.badge")}</span>
    </button>
  );
}

export function Header() {
  const t = useT();
  const auth = useAuth();
  const server = auth.mode === "server";
  const { ui, setPaletteOpen, undo, redo, canUndo, canRedo } = useEditor();
  const top = ui.navMode === "top";
  return (
    <header className={cx(top && "nav-top", "flex min-h-14 shrink-0 flex-wrap items-center gap-2 max-[639px]:gap-1 border-b border-line-soft bg-surface px-3 max-[767px]:py-2")}>
      <h1 className="contents"><Brand className="shrink-0 max-[1199px]:[&>span]:hidden" /></h1>
      <PanelsToggle header />
      {top && <NavTabs />}
      <HelpMenu />
      <button type="button" data-guide="search" onClick={() => setPaletteOpen(true)} aria-label={t("palette.open")}
        className="ml-auto flex h-9 items-center gap-2 rounded-md border border-line bg-sunken px-3 text-sm text-faint hover:border-accent min-[1700px]:w-64">
        <Search size={15} aria-hidden="true" />
        <span className="hidden flex-1 truncate text-left min-[1700px]:inline">{t("palette.open")}</span>
        <span className="contents max-[1499px]:hidden"><Kbd>{t("palette.shortcut")}</Kbd></span>
      </button>
      <div data-guide="undo" className="flex items-center">
        <IconButton size="sm" variant="ghost" label={t("action.undo")} disabled={!canUndo} onClick={undo}><Undo2 size={18} /></IconButton>
        <IconButton size="sm" variant="ghost" label={t("action.redo")} disabled={!canRedo} onClick={redo}><Redo2 size={18} /></IconButton>
      </div>
      <SyncControls />
      <DebugBadge />
      <span className="mx-1 h-6 w-px bg-line-soft max-[639px]:hidden" aria-hidden="true" />
      {server && <ConnectionButton />}
      <SettingsMenu />
      {server && <AccountMenu />}
    </header>
  );
}
