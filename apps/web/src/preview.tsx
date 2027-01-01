// Preview of the dashboard (replica of homepage) with selection, reordering and quick actions.
import { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";
import type { Bookmark, BookmarkGroup, Config, Group, GroupKind, InfoWidget, Service, ServiceGroup } from '@hpe/core';
import { CATALOG_BY_TYPE, RIGHT_ALIGNED_INFO, childGroups, tabsOf, moveItem, moveGroup, reorderSubset, startsCollapsed, joinLayout, patchGroup } from '@hpe/core';
import { ChevronDown, CloudSun, Cpu, Copy, GripVertical, HardDrive, MemoryStick, Network, Pencil, Plus, Thermometer, Timer, Trash2 } from "lucide-react";
import { BoardDnd, GroupList, ItemList, SortableBox, SortableList, DragHandle, ZoomCtx } from './dnd';
import { BookmarkTile, DashFrame, DashPage, PageWidth, ServiceTile, groupColumns, headClass, needsWide, previewZoom, rowColumns } from './dashboard';
import type { Tag } from './dashboard';
import type { Board } from './dnd';
import { useEditor } from './context';
import type { Selection } from './context';
import { IconButton, cx } from './ui';
import { useBoardActions } from './board-actions';
import { InfoWidgetMenu, useOpenInfo } from './info-menu';
import { clockSample, textSize } from './option-ui';
import { useAuth } from './auth';
import { localImageUrl } from './local-image';
import type { ImageDirs } from './local-image';
import { useT } from './context';



interface IconInfo { url?: string; mono?: boolean; local?: boolean; color?: string | null }

export function resolveIcon(icon: string | undefined | null, dirs: ImageDirs): IconInfo | null {
  if (!icon) return null;
  const raw = icon.trim();
  if (/^https?:\/\//i.test(raw)) return { url: raw, mono: false };
  if (raw.startsWith("/")) return { local: true, url: localImageUrl(raw, dirs) ?? undefined };
  const parts = raw.split("-#");
  const base = parts[0];
  const color = parts[1] ? `#${parts[1]}` : null;
  if (base.startsWith("mdi-")) return { url: `https://cdn.jsdelivr.net/npm/@mdi/svg@latest/svg/${base.slice(4)}.svg`, mono: true, color };
  if (base.startsWith("si-")) return { url: `https://cdn.jsdelivr.net/npm/simple-icons@latest/icons/${base.slice(3)}.svg`, mono: true, color };
  if (base.startsWith("sh-")) {
    const n = base.slice(3); const m = n.match(/\.(png|svg|webp)$/); const ext = m ? m[1] : "png";
    return { url: `https://cdn.jsdelivr.net/gh/selfhst/icons@main/${ext}/${m ? n.slice(0, -(ext.length + 1)) : n}.${ext}`, mono: false };
  }
  const m = base.match(/\.(png|svg|webp)$/); const ext = m ? m[1] : "png";
  const name = m ? base.slice(0, -(ext.length + 1)) : base;
  return { url: `https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/${ext}/${name}.${ext}`, mono: false };
}


/** `fallback` replaces the initials while the icon is loading or cannot be found (the icon field shows a neutral symbol, not the name). */
export function ServiceIcon({ icon, name, size = 32, iconStyle, fallback }: { icon: string; name?: string; size?: number; iconStyle?: string; fallback?: ReactNode }) {
  const dirs = useAuth().imageDirs;
  const info = useMemo(() => resolveIcon(icon, dirs), [icon, dirs]);
  /* kept with its address: a cached image loads before an effect could reset the state */
  const [loaded, setLoaded] = useState<{ url: string; state: "ok" | "err" } | null>(null);
  const state = loaded && loaded.url === info?.url ? loaded.state : "load";
  const box = { width: size, height: size, flexShrink: 0 };
  /* Array.from keeps an emoji at the start of the name in one piece (slice would cut a surrogate pair) */
  const initials = fallback !== undefined ? <div style={{ ...box, display: "flex", alignItems: "center", justifyContent: "center" }}>{fallback}</div> : (
    <div style={{ ...box, borderRadius: 6, backgroundColor: "rgba(255,255,255,0.12)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.42, fontWeight: 600, opacity: 0.8 }}>
      {info && info.local ? "/" : Array.from(name || "?").slice(0, 2).join("").toUpperCase()}</div>
  );
  if (!info || !info.url) return initials;
  const { url } = info;
  /* The image is loaded by the browser only when it is near the screen (loading="lazy"). A mono icon (mdi, si) is
     then drawn as a mask in the chosen color; the hidden image is only the probe that tells whether it exists. */
  const shown = state === "ok" && !info.mono;
  /* inside the replicated dashboard the palette sets these colours, see homepage.css */
  const bg = info.color ? info.color : iconStyle === "theme" ? "var(--hp-icon-theme, currentColor)" : undefined;
  return (
    <span style={{ ...box, position: "relative", display: "inline-block" }}>
      {state !== "ok" && <span style={{ position: "absolute", inset: 0 }}>{initials}</span>}
      {state === "ok" && info.mono && (
        <span style={{ position: "absolute", inset: 0, backgroundColor: bg, backgroundImage: bg ? undefined : "var(--hp-icon-gradient, linear-gradient(135deg,#a5b4fc,#67e8f9))",
          WebkitMaskImage: `url(${JSON.stringify(info.url)})`, maskImage: `url(${JSON.stringify(info.url)})`, WebkitMaskSize: "contain", maskSize: "contain",
          WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat", WebkitMaskPosition: "center", maskPosition: "center" }} />
      )}
      {state !== "err" && (
        <img key={url} src={url} alt="" loading="lazy" decoding="async" onLoad={() => setLoaded({ url, state: "ok" })} onError={() => setLoaded({ url, state: "err" })}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", opacity: shown ? 1 : 0, pointerEvents: "none" }} />
      )}
    </span>
  );
}


/* ---------------------- Preview ---------------------- */

const RESOURCES = { cpu: Cpu, memory: MemoryStick, disk: HardDrive, cputemp: Thermometer, uptime: Timer, network: Network };

function InfoWidgetBar({ cfg, zoom, ring, onReorder }: { cfg: Config; zoom: number; ring: string; onReorder: (ids: string[], from: number, to: number) => void }) {
  const t = useT();
  const { infoSel } = useEditor();
  const open = useOpenInfo();
  const get = (w: InfoWidget, k: string): string | undefined => (w.fields.find(([fk]) => fk === k) || [])[1];

  const content = (w: InfoWidget): ReactNode => {
    if (w.type === "resources") {
      return (
        <div className="hp-resources">
          {(Object.keys(RESOURCES) as Array<keyof typeof RESOURCES>).filter((k) => get(w, k) && get(w, k) !== "false").map((k) => {
            const Icon = RESOURCES[k];
            return (
              <div key={k} className="information-widget-resource">
                <Icon size={20} className="resource-icon" />
                <div className="hp-res"><div><span className="resource-value">–</span><span>{k}</span></div><div className="resource-usage" /></div>
              </div>
            );
          })}
          {get(w, "label") && <span className="secondary-text" style={{ alignSelf: "center" }}>{get(w, "label")}</span>}
        </div>
      );
    }
    if (w.type === "search") return <div className="hp-search-box"><input type="text" readOnly disabled aria-hidden="true" value="" placeholder={t("preview.search", { provider: get(w, "provider") || "?" })} /></div>;
    if (w.type === "datetime") return <span className="tabular-nums" style={{ fontSize: textSize(get(w, "text_size") || "lg") }}>{clockSample(w.fields, cfg.settings.language) ?? "–"}</span>;
    if (w.type === "openmeteo" || w.type === "openweathermap") return <div className="widget-inner"><CloudSun size={20} /><div><span className="primary-text">{get(w, "label") || t("preview.weather")}</span><span className="secondary-text">–°</span></div></div>;
    if (w.type === "logo") return <ServiceIcon icon={get(w, "icon") || "mdi-home"} name="logo" size={48} iconStyle={cfg.settings.iconStyle} />;
    if (w.type === "greeting") return <span style={{ fontSize: textSize(get(w, "text_size") || "xl") }}>{get(w, "text") || t("preview.greeting")}</span>;
    return <span className="secondary-text">{w.type}</span>;
  };
  /* Wrapper for sorting: handle appears on hover */
  const render = (w: InfoWidget) => (
    <SortableBox key={w.id} id={w.id} type="widget" className={cx("group/chip relative flex", w.type === "search" && "hp-search")}>
      <div {...tile(() => open(w.id))} title={t("preview.openWidget")} className={`widget-container information-widget-${w.type}`} style={{ cursor: "pointer", ...(infoSel === w.id && { outline: `2px solid ${ring}`, outlineOffset: 2, borderRadius: 6 }) }}>{content(w)}</div>
      <DragHandle zoom={1 / zoom} className="absolute -left-1.5 -top-2.5 z-10 hidden h-6 w-6 items-center justify-center rounded border border-line bg-surface text-muted shadow-pop hover:text-fg group-hover/chip:flex group-focus-within/chip:flex"><GripVertical size={12} /></DragHandle>
    </SortableBox>
  );

  /* Left and right are separate sort areas, the order in the file is preserved */
  const side = (list: InfoWidget[]) => (
    <SortableList ids={list.map((w) => w.id)} strategy="horizontal" nameOf={(id: string) => cfg.infoWidgets.find((w) => w.id === id)?.type || id}
      onReorder={(from: number, to: number) => onReorder(list.map((w) => w.id), from, to)}>
      {list.map(render)}
    </SortableList>
  );
  return (
    <div id="information-widgets" className={headClass(cfg.settings)}>
      <div id="widgets-wrap">
        {side(cfg.infoWidgets.filter((w) => !RIGHT_ALIGNED_INFO.includes(w.type)))}
        <div id="information-widgets-right">
          {side(cfg.infoWidgets.filter((w) => RIGHT_ALIGNED_INFO.includes(w.type)))}
          <InfoWidgetMenu trigger={<button className="hp-add" style={{ alignSelf: "center" }}><Plus size={14} />{t("preview.addWidget")}</button>} />
        </div>
      </div>
    </div>
  );
}


/** Click and keyboard (Enter, Space) activation for a preview tile */
const tile = (activate: () => void) => ({
  role: "button", tabIndex: 0, onClick: activate,
  onKeyDown: (e: ReactKeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activate(); } },
});

interface CardProps { cfg: Config; onSelect: (s: Selection) => void }

function ServiceCard({ s, g, cfg, onSelect }: CardProps & { s: Service; g: ServiceGroup }) {
  /* As in services/item.jsx: ping, siteMonitor and container are checked one by one, several tags stand side by side. */
  const style = s.statusStyle || cfg.settings.statusStyle;
  const ms = (n: number) => (style === "basic" ? "up" : `${n} ms`);
  const tags: Tag[] = [];
  if (s.ping) tags.push({ kind: "ping", text: ms(12) });
  if (s.siteMonitor) tags.push({ kind: "siteMonitor", text: ms(48) });
  if (s.container) tags.push({ kind: "container", text: "running" });
  if (s.proxmoxNode && s.proxmoxVMID) tags.push({ kind: "proxmox", text: "running" });
  const blocks = (s.widgets || []).filter((w) => w.type || w.fields.length).map((w) => {
    let labels: string[] = [];
    if (w.type === "customapi") {
      if (w.mappingsMode === "dynamic") labels = [(w.dynamic || {}).name || "name", (w.dynamic || {}).label || "label"];
      else labels = (w.mappings || []).map((m) => m.label || m.field || "field").filter(Boolean);
    }
    if (!labels.length) {
      const f = w.fields.find(([k]) => k === "fields");
      labels = f ? String(f[1]).replace(/[\[\]"']/g, "").split(",").map((x) => x.trim()).filter(Boolean) : [];
    }
    if (!labels.length) labels = CATALOG_BY_TYPE[w.type]?.a?.slice(0, 4) ?? []; // homepage shows four values unless "fields" names others
    if (!labels.length) labels = Array(4).fill(w.type || "widget");
    return labels.slice(0, 8).map((label): [string, string] => ["–", label]);
  });
  return <ServiceTile {...tile(() => onSelect({ groupId: g.id, itemId: s.id }))} style={{ cursor: "pointer" }} name={s.name} description={s.description} tags={tags} dots={style === "dot"} blocks={blocks}
    icon={s.icon && <ServiceIcon icon={s.icon} name={s.name} size={32} iconStyle={cfg.settings.iconStyle} />} />;
}

const iconsOnly = (g: Group, cfg: Config) => g.kind === "bookmark" && (g.iconsOnly || cfg.settings.bookmarksStyle === "icons");

function BookmarkCard({ b, g, cfg, onSelect }: CardProps & { b: Bookmark; g: BookmarkGroup }) {
  const only = iconsOnly(g, cfg);
  let host = "";
  try { host = b.href ? new URL(b.href).hostname : ""; } catch { host = ""; }
  return <BookmarkTile {...tile(() => onSelect({ groupId: g.id, itemId: b.id }))} iconOnly={only} name={b.name} description={b.description || host}
    icon={b.icon ? <ServiceIcon icon={b.icon} name={b.name} size={only ? 28 : 20} iconStyle={cfg.settings.iconStyle} /> : (b.abbr || Array.from(b.name || "?").slice(0, 2).join("").toUpperCase())} />;
}



function GroupName({ g, onRename }: { g: Group; onRename: (name: string) => void }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  if (!editing) return <span onDoubleClick={() => setEditing(true)} title={t("preview.renameHint")} style={{ cursor: "text" }}>{g.name}</span>;
  return (
    <input autoFocus defaultValue={g.name} aria-label={t("field.nameLabel")} onFocus={(e) => e.target.select()}
      onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== g.name) onRename(v); setEditing(false); }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.currentTarget.value = g.name; e.currentTarget.blur(); } }}
      style={{ font: "inherit", color: "inherit", background: "transparent", border: "1px solid currentColor", borderRadius: 4, padding: "0 4px", textTransform: "inherit", letterSpacing: "inherit", minWidth: 80, width: `${Math.max(8, g.name.length + 2)}ch` }} />
  );
}

export function Preview({ cfg, selected, onSelect }: { cfg: Config; selected: Selection | null; onSelect: (s: Selection) => void }) {
  const t = useT();
  const { setCfg, setGroups, setSelected, setNav, setUi, trial } = useEditor();
  const actions = useBoardActions();
  const openPanel = (sel: Selection) => { setSelected(sel); setNav("dash"); setUi({ collapsed: false }); };
  const addItem = (g: Group) => openPanel({ groupId: g.id, itemId: actions.addItem(g).id });
  const addGroup = (kind: GroupKind) => openPanel({ groupId: actions.addGroup(kind).id, itemId: null });
  const ring = `rgb(var(${cfg.settings.theme === "light" ? "--ring-on-light" : "--ring-on-dark"}))`;

  /* The page is laid out for a laptop or a large monitor and shrunk to the pane, as far as it stays readable */
  const paneRef = useRef<HTMLDivElement>(null);
  const [pane, setPane] = useState(1280);
  useLayoutEffect(() => {
    const el = paneRef.current;
    if (!el) return;
    const measure = () => { if (el.clientWidth) setPane(el.clientWidth); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const zoom = previewZoom(pane, needsWide(cfg));
  const pageWidth = Math.round(pane / zoom);

  /* As in homepage: the header folds a group (unless disableCollapse); a group starts folded by its own initiallyCollapsed or else
     by groupsInitiallyCollapsed. Changing those settings restarts from them; the folding done here is not written to any file. */
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const startKey = cfg.groups.map((g) => `${g.id}:${startsCollapsed(g, cfg.settings)}`).join("|");
  useEffect(() => { setFolded({}); }, [startKey, cfg.settings.disableCollapse]);
  const canFold = (g: Group) => g.header && !cfg.settings.disableCollapse;
  const isFolded = (g: Group) => canFold(g) && (folded[g.id] ?? startsCollapsed(g, cfg.settings));

  const top = childGroups(cfg.groups); // nested groups are shown inside their group
  const tabs = tabsOf(cfg.groups);
  const [activeTab, setActiveTab] = useState<string | null>(tabs[0] || null);
  useEffect(() => { if (tabs.length && !tabs.includes(activeTab ?? "")) setActiveTab(tabs[0]); }, [tabs.join()]);
  const visible = tabs.length ? top.filter((g) => !g.tab || g.tab === activeTab) : top;

  const header = (g: Group) => g.header && (
    <div className="hp-group-head">
      {g.icon && <div className={`${g.kind}-group-icon`}><ServiceIcon icon={g.icon} name={g.name} size={28} iconStyle={cfg.settings.iconStyle} fallback={null} /></div>}
      <h2 className={`${g.kind}-group-name`}><GroupName g={g} onRename={(name: string) => setGroups((gs) => joinLayout(patchGroup(gs, g.id, { name }), g.id))} /></h2>
      {canFold(g) && (
        <button aria-expanded={!isFolded(g)} aria-label={t(isFolded(g) ? "preview.expandGroup" : "preview.collapseGroup", { name: g.name })}
          onClick={() => setFolded((f) => ({ ...f, [g.id]: !isFolded(g) }))} className="ml-auto inline-flex h-7 w-7 items-center justify-center opacity-60 hover:opacity-100">
          <ChevronDown size={18} style={{ transform: isFolded(g) ? "rotate(-90deg)" : "none" }} />
        </button>
      )}
    </div>
  );

  const cardOf = (it: Service | Bookmark, g: Group) => (g.kind === "service"
    ? <ServiceCard s={it as Service} g={g} cfg={cfg} onSelect={onSelect} />
    : <BookmarkCard b={it as Bookmark} g={g} cfg={cfg} onSelect={onSelect} />);

  /* The editor's own tools keep their size while the page is shrunk */
  const tools = { zoom: 1 / zoom };

  /* Wrapper around each tile: handle and tools appear on hover, keyboard focus shows them too */
  const renderCard = (it: Service | Bookmark, g: Group) => (
    <SortableBox as="li" key={it.id} id={it.id} type="item" className={`${g.kind} group/card`} attrs={{ id: it.elementId || undefined, "data-name": it.name }}
      style={selected?.itemId === it.id ? { outline: `2px solid ${ring}`, outlineOffset: 2, borderRadius: 6 } : undefined}>
      {cardOf(it, g)}
      <div style={tools} className="absolute -top-2.5 right-2 z-10 hidden items-center rounded-md border border-line bg-surface shadow-pop group-hover/card:flex group-focus-within/card:flex">
        <DragHandle className="inline-flex h-8 w-8 items-center justify-center rounded text-muted hover:text-fg"><GripVertical size={14} /></DragHandle>
        <IconButton size="sm" label={t("tip.duplicate")} onClick={() => openPanel({ groupId: g.id, itemId: actions.duplicateItem(g, it).id })}><Copy size={13} /></IconButton>
        <IconButton size="sm" label={t("tip.deleteItem")} onClick={() => actions.deleteItem(g, it)}><Trash2 size={13} className="text-danger" /></IconButton>
      </div>
    </SortableBox>
  );

  const addTile = (g: Group) => (
    <li key="add" className="flex pb-2">
      <button onClick={() => addItem(g)} aria-label={t("tree.addItem")} title={t("tree.addItem")} className="hp-add w-full" style={{ padding: 0 }}><Plus size={16} /></button>
    </li>
  );

  const renderItems = (g: Group, board: Board) => board.itemsOf(g.id).map((iid) => board.itemById[iid]).filter(Boolean).map((it) => renderCard(it, g));

  /* As in src/pages/index.jsx: all groups live in one shared flow area in the order of the layout block.
     Groups with style row take the full width, the others share the columns. */
  const renderGroup = (gid: string, board: Board): ReactNode => {
    const g = board.groupById[gid];
    const full = g.style === "row";
    const inside = board.groupsIn(g.id);
    const only = iconsOnly(g, cfg);
    const equal = g.kind === "service" && (g.useEqualHeights ?? cfg.settings.useEqualHeights);
    return (
      <SortableBox key={g.id} id={g.id} type="group" parent={g.parent} className={cx("relative [&:focus-within>.group-tools]:flex [&:hover>.group-tools]:flex", g.kind === "service" ? "services-group" : "bookmark-group", g.parent && "subgroup")}
        style={{ ["--hp-basis" as string]: full || g.parent ? "100%" : `${100 / groupColumns(pageWidth, g.kind, cfg.settings)}%`, ["--hp-cols" as string]: full ? rowColumns(pageWidth, g.columns || 3) : 1 }}>
        <div style={tools} className="group-tools absolute -top-2.5 right-0 z-10 hidden items-center rounded-md border border-line bg-surface shadow-pop">
          <DragHandle className="inline-flex h-8 w-8 items-center justify-center rounded text-muted hover:text-fg"><GripVertical size={14} /></DragHandle>
          <IconButton size="sm" label={t("preview.editGroup")} onClick={() => openPanel({ groupId: g.id, itemId: null })}><Pencil size={13} /></IconButton>
          <IconButton size="sm" label={t("tip.deleteGroup")} onClick={() => actions.deleteGroup(g)}><Trash2 size={13} className="text-danger" /></IconButton>
        </div>
        {header(g)}
        {!isFolded(g) && (
          <ul className={cx(g.kind === "service" ? "services-list" : "bookmark-list", only ? "hp-icons" : full && "hp-row", equal && "hp-equal", !g.header && "hp-headless")}>
            <ItemList gid={g.id} strategy={full || only ? "rect" : "vertical"}>{renderItems(g, board)}</ItemList>{addTile(g)}
          </ul>
        )}
        {/* as in homepage: nested groups below the services, side by side if the group has style row */}
        {!isFolded(g) && inside.length > 0 && (
          <div className="hp-subgroups">
            <GroupList parent={g.id} strategy={full ? "rect" : "vertical"}>{inside.map((id) => renderGroup(id, board))}</GroupList>
          </div>
        )}
      </SortableBox>
    );
  };

  return (
    <PageWidth.Provider value={pageWidth}>
    <ZoomCtx.Provider value={zoom}>
    <div ref={paneRef} className="h-full">
      <DashFrame look={cfg} style={{ zoom }}>
        <DashPage fullWidth={cfg.settings.fullWidth}>
          <InfoWidgetBar cfg={cfg} zoom={zoom} ring={ring}
            onReorder={(ids: string[], from: number, to: number) => setCfg((c) => ({ ...c, infoWidgets: reorderSubset(c.infoWidgets, ids, from, to) }))} />
          {tabs.length > 0 && (
            <div id="tabs">
              <ul id="myTab" role="tablist">
                {tabs.map((tb) => <li key={tb} role="presentation"><button id={`${tb}-tab`} role="tab" aria-selected={tb === activeTab} onClick={() => setActiveTab(tb)}>{tb}</button></li>)}
              </ul>
            </div>
          )}
          {/* an arrangement on trial shows another order than the configuration, a move would land in the wrong place */}
          <BoardDnd groups={cfg.groups} locked={!!trial && "arrange" in trial}
            onMoveItem={(id: string, gid: string, index: number) => setGroups((gs) => [...moveItem(gs, id, gid, index)])}
            onMoveGroup={(id: string, index: number) => setGroups((gs) => [...moveGroup(gs, id, index)])}
            renderOverlay={(active: { id: string; type: string }, board: Board) => {
              const g = board.groupById[active.type === "group" ? active.id : board.containerOf(active.id) ?? ""];
              const it = board.itemById[active.id];
              if (!g || (active.type !== "group" && !it)) return null;
              return (
                <DashFrame look={cfg} bare style={{ zoom, opacity: 0.95 }}>
                  {active.type === "group" ? <div className={g.kind === "service" ? "services-group" : "bookmark-group"}><h2 className={`${g.kind}-group-name`}>{g.name}</h2></div>
                    : <ul className={cx(g.kind === "service" ? "services-list" : "bookmark-list hp-headless", iconsOnly(g, cfg) && "hp-icons")} style={{ marginTop: 0 }}><li className={g.kind}>{cardOf(it, g)}</li></ul>}
                </DashFrame>
              );
            }}>
            {(board: Board) => (
              <div id="layout-groups">
                <GroupList strategy="rect">
                  {board.groupsIn().filter((gid) => visible.some((v) => v.id === gid)).map((gid) => renderGroup(gid, board))}
                </GroupList>
              </div>
            )}
          </BoardDnd>
          <div style={{ display: "flex", gap: 8, margin: "8px 36px 0", flexWrap: "wrap" }}>
            {!visible.length && <p className="w-full" style={{ fontSize: 14 }}>{t("preview.noGroups")}</p>}
            {(["service", "bookmark"] as const).map((kind) => (
              <button key={kind} onClick={() => addGroup(kind)} className="hp-add"><Plus size={14} />{kind === "service" ? t("tree.addServiceGroup") : t("tree.addBookmarkGroup")}</button>
            ))}
          </div>
        </DashPage>
      </DashFrame>
    </div>
    </ZoomCtx.Provider>
    </PageWidth.Provider>
  );
}
