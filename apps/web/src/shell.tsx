// List column, detail panel and divider.
import { isValidElement, useEffect, useRef, useState } from "react";
import type { Dispatch, MouseEvent as ReactMouseEvent, ReactNode, SetStateAction } from "react";
import { AlertTriangle, Info, Plus, Trash2, Copy, FileText, X, ChevronRight, ChevronsDownUp, ChevronsUpDown, FolderInput, FolderPlus, Gauge, GripVertical, Server, SquareCheck, Bookmark as BookmarkIcon } from "lucide-react";
import type { Bookmark, Group, GroupKind, InfoWidget, Service } from '@hpe/core';
import { childGroups, groupTree, itemsOf, moveItem, moveGroup, nestGroup, joinLayout, arrayMove, reorderSubset, RIGHT_ALIGNED_INFO } from '@hpe/core';
import { BoardDnd, GroupList, ItemList, SortableBox, SortableList, DragHandle, useBoard } from './dnd';
import type { Board } from './dnd';
import { useAuth } from './auth';
import { useT, useEditor } from './context';
import { ServiceIcon, resolveIcon } from './preview';
import { GlobalPanel, ServiceForm, BookmarkForm, GroupForm, InfoWidgetEditor } from './forms';
import { DocLink, Hint, textareaCls } from './forms-ui';
import { AREA_BAR, Button, IconButton, MenuItem, Popover, Segmented, cx, useConfirm } from './ui';
import { NAV } from './nav';
import { useBoardActions } from './board-actions';
import { InfoIcon, InfoWidgetMenu, infoLabel, useAddInfo } from './info-menu';
import { BackupDetail, BackupList } from './backups-ui';

/* ---------------------------------------------------------------- Parts */

const ListHeader = ({ title, children }: { title: ReactNode; children?: ReactNode }) => (
  <div className="flex items-center gap-2 px-3 py-2.5 border-b border-slate-800">
    <h2 className="flex-1 text-sm font-semibold text-slate-100">{title}</h2>
    {children}
  </div>
);

/* Actions of a row, visible on hover or via keyboard. They lie over the right end of the row, so the name has the full width
   and nothing jumps. Moving works by dragging. */
const rowActions = "absolute inset-y-0 right-0 flex items-center rounded-r-md bg-slate-800 pl-1 pr-1 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity";

const addLink = "flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 px-2 py-1.5";

/* Head of the detail panel: title, subtitle, below it the YAML file(s) the settings are written to. */
function FileChips({ files }: { files: string[] }) {
  const t = useT();
  const { files: out, setOutFile, setUi } = useEditor();
  /* A name opens that file in the YAML view of the main area; in a narrow window the panels step aside first */
  const open = (f: string) => {
    setOutFile(f);
    setUi({ mainView: "code", ...(matchMedia("(max-width: 899px)").matches ? { collapsed: true } : {}) });
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-1" title={t("detail.file", { files: files.join(", ") })}>
      {files.map((f) => (
        <button key={f} type="button" disabled={!(f in out)} onClick={() => open(f)} aria-label={t("detail.openYaml", { file: f })}
          className="inline-flex items-center gap-1 rounded-md border border-line-soft bg-sunken px-1.5 font-mono text-[0.8125rem] leading-5 text-fg-2 transition-colors enabled:hover:border-accent enabled:hover:text-accent disabled:cursor-default">
          <FileText size={12} aria-hidden="true" />{f}
        </button>
      ))}
    </span>
  );
}

function PanelHeader({ icon, title, subtitle, files, onClose }: { icon?: ReactNode; title: ReactNode; subtitle?: ReactNode; files?: string[]; onClose?: () => void }) {
  const t = useT();
  return (
    <div className="flex items-center gap-3 px-4 py-3 border-b border-line-soft min-h-[3.5rem]">
      {icon}
      <div className="min-w-0 flex-1">
        <h2 className="text-[1.0625rem] font-semibold text-fg truncate">{title}</h2>
        {(subtitle || files) && (
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-muted">
            {subtitle && <span className="truncate">{subtitle}</span>}
            {files && <FileChips files={files} />}
          </div>
        )}
      </div>
      {onClose && <IconButton size="sm" label={t("detail.close")} onClick={onClose}><X size={16} /></IconButton>}
    </div>
  );
}

/** Name of the group with the ones it is nested in: "Media / Arr" */
const pathOf = (groups: Group[], g: Group): string => {
  const parent = groups.find((x) => x.id === g.parent);
  return parent ? `${pathOf(groups, parent)} / ${g.name}` : g.name;
};

/* Which files the settings of an item, a group or a category are written to */
const fileOfItem = (g: Group) => (g.kind === "bookmark" ? "bookmarks.yaml" : "services.yaml");
const filesOfGroup = (g: Group) => [fileOfItem(g), "settings.yaml"];
/** Categories about the server: they need one and belong to no file */
const SERVER_ONLY = new Set(["images", "log"]);
const filesOfCategory = (id: string | null) => (id === "docker" || id === "proxmox" || id === "kubernetes" ? [`${id}.yaml`] : SERVER_ONLY.has(id ?? "") ? [] : id === "templates" ? ["settings.yaml", "custom.css"] : ["settings.yaml"]);

const Empty = ({ children }: { children?: ReactNode }) => <div className="p-6 text-sm text-slate-400 text-center">{children}</div>;

/* ------------------------------------------------------------------- Baum */

const KIND_ICON = { service: Server, bookmark: BookmarkIcon };

/** One of the two parts of the page in the structure: the info bar and the groups */
const Part = ({ title, counts, open, onToggle, children }: { title: string; counts: string; open: boolean; onToggle: () => void; children: ReactNode }) => (
  <section className="border-b border-line-soft">
    <h3>
      <button type="button" aria-expanded={open} onClick={onToggle} className={cx(AREA_BAR, "flex w-full items-center gap-1.5 text-left hover:text-accent")}>
        <ChevronRight size={15} aria-hidden="true" className={cx("shrink-0 transition-transform", open && "rotate-90")} />
        {/* in a narrow list the counts go below the title */}
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
          <span>{title}</span> <span className="text-xs font-normal text-muted">{counts}</span>
        </span>
      </button>
    </h3>
    {open && children}
  </section>
);

/** "1 entry", "4 entries" */
const counted = (t: ReturnType<typeof useT>, what: "widget" | "group" | "entry", count: number) => t(`count.${what}.${count === 1 ? "one" : "many"}`, { count });

const newButton = "flex flex-col items-center gap-1 rounded-md px-1 py-1.5 text-[0.8125rem] leading-tight text-accent hover:bg-sunken";
const NewIcon = ({ icon: Icon }: { icon: typeof Server }) => <span aria-hidden="true" className="flex items-center gap-0.5"><Plus size={12} /><Icon size={18} /></span>;

function StructureTree() {
  const t = useT();
  const { cfg, setGroups, selected, setSelected, infoSel } = useEditor();
  const [parts, setParts] = useState({ info: false, board: true });
  /* Groups are collapsed at startup; the group of the selected item expands and stays open when collapsed. */
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const selGroup = selected ? selected.groupId : null;
  /* the group itself and those it is nested in */
  const pathTo = (id: string | null | undefined): string[] => (id ? [id, ...pathTo(cfg.groups.find((g) => g.id === id)?.parent)] : []);
  const opened = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, true]));
  const selPath = pathTo(selGroup).join();
  useEffect(() => { if (selPath) { setOpen((o) => ({ ...o, ...opened(selPath.split(",")) })); setParts((p) => ({ ...p, board: true })); } }, [selPath, selected]);
  useEffect(() => { if (infoSel) setParts((p) => ({ ...p, info: true })); }, [infoSel]);
  /* What was picked in the preview, changed as text or just added can lie outside the visible part. Its row is only there once its group is open */
  const listRef = useRef<HTMLDivElement>(null);
  const scrollDue = useRef(false);
  useEffect(() => { scrollDue.current = true; }, [selected, infoSel]);
  useEffect(() => {
    const row = scrollDue.current && listRef.current?.querySelector('[aria-current="true"]');
    if (row) { row.scrollIntoView({ block: "nearest" }); scrollDue.current = false; }
  }, [selected, infoSel, open, parts]);
  const expandAll = () => { setOpen(opened(cfg.groups.map((g) => g.id))); setParts((p) => ({ ...p, board: true })); };
  const collapseAll = () => setOpen(opened(pathTo(selGroup)));
  const actions = useBoardActions();
  const addGroup = (kind: GroupKind) => setSelected({ groupId: actions.addGroup(kind).id, itemId: null });
  /* Selection mode: ids of the ticked items, null while it is off */
  const [marked, setMarked] = useState<ReadonlySet<string> | null>(null);
  const marking = !!marked;
  useEffect(() => {
    if (!marking) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented) setMarked(null); }; // a dialog or popup prevents the default
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [marking]);
  return (
    <>
      <ListHeader title={t("nav.structure")}>
        <IconButton size="sm" label={t("select.start")} aria-pressed={marking} onClick={() => setMarked(marking ? null : new Set())}><SquareCheck size={16} className={marking ? "text-accent" : ""} /></IconButton>
        {/* one button: expands while any group is closed, collapses once all are open */}
        {cfg.groups.every((g) => open[g.id])
          ? <IconButton size="sm" label={t("tree.collapseAll")} onClick={collapseAll}><ChevronsDownUp size={16} /></IconButton>
          : <IconButton size="sm" label={t("tree.expandAll")} onClick={expandAll}><ChevronsUpDown size={16} /></IconButton>}
      </ListHeader>
      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto">
      <Part title={t("info.bar")} counts={counted(t, "widget", cfg.infoWidgets.length)} open={parts.info} onToggle={() => setParts((p) => ({ ...p, info: !p.info }))}><InfoList /></Part>
      <Part title={t("tree.board")} counts={`${counted(t, "group", cfg.groups.length)} · ${counted(t, "entry", cfg.groups.reduce((sum, g) => sum + g.items.length, 0))}`} open={parts.board} onToggle={() => setParts((p) => ({ ...p, board: !p.board }))}>
      <BoardDnd groups={cfg.groups}
        onMoveItem={(id: string, gid: string, index: number) => setGroups((gs) => [...moveItem(gs, id, gid, index)])}
        onMoveGroup={(id: string, index: number) => setGroups((gs) => [...moveGroup(gs, id, index)])}
        renderOverlay={(active: { id: string; type: string }, board: Board) => (
          <div className="rounded-md border border-sky-500 bg-slate-800 px-3 py-1.5 text-sm font-medium shadow-pop">
            {(board.groupById[active.id] || board.itemById[active.id])?.name}
          </div>
        )}>
        <TreeBody open={open} setOpen={setOpen} marked={marked} setMarked={setMarked} />
      </BoardDnd>
      </Part>
      </div>
      {marked ? <SelectionBar marked={marked} setMarked={setMarked} onMoved={(to) => setOpen((o) => ({ ...o, ...opened(pathTo(to)) }))} /> : (
        <div className="grid grid-cols-3 gap-1 border-t border-line-soft p-1.5">
          <InfoWidgetMenu trigger={<button type="button" title={t("info.add")} className={newButton}><NewIcon icon={Gauge} />{t("preview.addWidget")}</button>} />
          <button type="button" title={t("cmd.newServiceGroup")} onClick={() => addGroup("service")} className={newButton}><NewIcon icon={KIND_ICON.service} />{t("tree.newServices")}</button>
          <button type="button" title={t("cmd.newBookmarkGroup")} onClick={() => addGroup("bookmark")} className={newButton}><NewIcon icon={KIND_ICON.bookmark} />{t("tree.newBookmarks")}</button>
        </div>
      )}
    </>
  );
}

/* What to do with the ticked items */
function SelectionBar({ marked, setMarked, onMoved }: { marked: ReadonlySet<string>; setMarked: (m: ReadonlySet<string> | null) => void; onMoved: (groupId: string) => void }) {
  const t = useT();
  const { cfg } = useEditor();
  const actions = useBoardActions();
  /* only what still exists: undo or the form can remove a ticked item */
  const ids = new Set(cfg.groups.flatMap((g) => itemsOf(g)).map((it) => it.id).filter((id) => marked.has(id)));
  const kinds = new Set(cfg.groups.filter((g) => itemsOf(g).some((it) => ids.has(it.id))).map((g) => g.kind));
  const mixed = kinds.size > 1;
  const done = useRef<HTMLButtonElement>(null);
  const remove = async () => {
    if (!(await actions.deleteItems(ids))) return;
    setMarked(new Set());
    setTimeout(() => done.current?.focus()); // the delete button is disabled now and cannot take the focus back from the dialog
  };
  const targets = childGroups(cfg.groups).flatMap((g) => groupTree(cfg.groups, g)).filter((g) => kinds.has(g.kind));
  return (
    <div role="group" aria-label={t("select.start")} className="border-t border-slate-800 px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span role="status" className="mr-auto text-sm text-fg-2">{t("select.count", { count: ids.size })}</span>
        <Popover align="start" className="!max-h-72" trigger={<Button size="sm" disabled={!ids.size || mixed}><FolderInput size={14} aria-hidden="true" />{t("select.move")}</Button>}>
          {(close) => targets.map((g) => (
            <MenuItem key={g.id} onClick={() => { actions.moveItems(ids, g.id); onMoved(g.id); close(); }}>{pathOf(cfg.groups, g) || t("item.unnamed")}</MenuItem>
          ))}
        </Popover>
        <Button size="sm" variant="danger" disabled={!ids.size} onClick={remove}><Trash2 size={14} aria-hidden="true" />{t("confirm.delete")}</Button>
        <Button ref={done} size="sm" onClick={() => setMarked(null)}>{t("select.done")}</Button>
      </div>
      {mixed && <p className="mt-1.5 text-xs text-muted">{t("select.mixed")}</p>}
    </div>
  );
}

function TreeBody({ open: openMap, setOpen, marked, setMarked }: {
  open: Record<string, boolean>; setOpen: Dispatch<SetStateAction<Record<string, boolean>>>;
  marked: ReadonlySet<string> | null; setMarked: (m: ReadonlySet<string>) => void;
}) {
  const t = useT();
  const board = useBoard();
  const actions = useBoardActions();
  const { cfg, selected, setSelected } = useEditor();

  const addItem = (g: Group) => {
    const it = actions.addItem(g);
    setOpen((o) => ({ ...o, [g.id]: true }));
    setSelected({ groupId: g.id, itemId: it.id });
  };
  const { deleteGroup, deleteItem } = actions;

  const renderGroup = (gid: string): ReactNode => {
    const g = board.groupById[gid];
    const open = !!openMap[g.id];
    const Kind = KIND_ICON[g.kind];
    const gSel = selected && selected.groupId === g.id && !selected.itemId;
    const count = board.itemsOf(g.id).length;
    const empty = !count && !board.groupsIn(g.id).length;
    return (
      <SortableBox key={g.id} id={g.id} type="group" parent={g.parent} className="mb-1">
        <div className={`group relative flex items-center rounded-md ${gSel ? "bg-sky-500/15" : "hover:bg-slate-800"}`}>
          {!marked && <DragHandle className="p-1.5 text-slate-500 hover:text-slate-200 opacity-60 group-hover:opacity-100 focus-visible:opacity-100 rounded"><GripVertical size={14} /></DragHandle>}
          <IconButton size="sm" label={t("tree.toggle")} aria-expanded={open} onClick={() => setOpen((o) => ({ ...o, [g.id]: !open }))}>
            <ChevronRight size={15} className={`transition-transform ${open ? "rotate-90" : ""}`} />
          </IconButton>
          <button type="button" onClick={() => setSelected({ groupId: g.id, itemId: null })} aria-current={gSel ? "true" : undefined}
            className="flex-1 min-w-0 flex items-center gap-1.5 text-left py-1 pr-1 text-sm font-semibold">
            <span className="shrink-0 text-muted" title={t(g.kind === "service" ? "tree.addServiceGroup" : "tree.addBookmarkGroup")}><Kind size={14} aria-hidden="true" /></span>
            <span className="truncate">{g.name || t("item.unnamed")}</span>{" "}
            <span title={counted(t, "entry", count)} className={cx("ml-auto inline-flex h-5 min-w-6 shrink-0 items-center justify-center rounded-full px-1.5 text-xs font-medium tabular-nums", empty ? "border border-dashed border-line text-muted" : "bg-fg/10 text-fg-2")}>{count}</span>
          </button>
          {!marked && <span className={rowActions}>
            <IconButton size="sm" label={t("tip.duplicate")} onClick={() => setSelected({ groupId: actions.duplicateGroup(g).id, itemId: null })}><Copy size={14} /></IconButton>
            <IconButton size="sm" label={t("tip.deleteGroup")} onClick={() => deleteGroup(g)}><Trash2 size={14} className="text-rose-400" /></IconButton>
          </span>}
        </div>
        {open && (
          <div className="ml-5 border-l border-slate-800 pl-1 min-h-[1.75rem]">
            <ItemList gid={g.id}>
              {board.itemsOf(g.id).map((iid) => {
                const it = board.itemById[iid];
                if (!it) return null;
                const iSel = selected && selected.itemId === it.id;
                const face = (
                  <>
                    <span className="w-5 h-5 flex items-center justify-center shrink-0">
                      {it.icon ? <ServiceIcon icon={it.icon} name={it.name} size={18} iconStyle={cfg.settings.iconStyle} /> : <span className="text-slate-500 text-xs">–</span>}
                    </span>
                    <span className="truncate">{it.name || t("item.unnamed")}</span>
                  </>
                );
                return (
                  <SortableBox key={it.id} id={it.id} type="item">
                    {marked ? (
                      <label className={`flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-sm ${marked.has(it.id) ? "bg-sky-500/15" : "hover:bg-slate-800"}`}>
                        <input type="checkbox" className="h-4 w-4 shrink-0 accent-sky-500" checked={marked.has(it.id)}
                          onChange={(e) => { const next = new Set(marked); if (e.target.checked) next.add(it.id); else next.delete(it.id); setMarked(next); }} />
                        {face}
                      </label>
                    ) : <div className={`group relative flex items-center rounded-md ${iSel ? "bg-sky-500/15 text-sky-300" : "hover:bg-slate-800"}`}>
                      <DragHandle className="p-1.5 text-slate-500 hover:text-slate-200 opacity-50 group-hover:opacity-100 focus-visible:opacity-100 rounded"><GripVertical size={13} /></DragHandle>
                      <button type="button" onClick={() => setSelected({ groupId: g.id, itemId: it.id })} aria-current={iSel ? "true" : undefined}
                        className="flex-1 min-w-0 flex items-center gap-2 text-left px-1.5 py-1.5 text-sm">
                        {face}
                      </button>
                      <span className={rowActions}>
                        <IconButton size="sm" label={t("tip.duplicate")} onClick={() => setSelected({ groupId: g.id, itemId: actions.duplicateItem(g, it).id })}><Copy size={13} /></IconButton>
                        <IconButton size="sm" label={t("tip.deleteItem")} onClick={() => deleteItem(g, it)}><Trash2 size={13} className="text-rose-400" /></IconButton>
                      </span>
                    </div>}
                  </SortableBox>
                );
              })}
            </ItemList>
            {!marked && <div className="flex flex-wrap">
              <button type="button" onClick={() => addItem(g)} className={addLink}>
                <Plus size={12} /> {g.kind === "service" ? t("group.addServiceItem") : t("group.addBookmarkItem")}
              </button>
              {g.kind === "service" && (
                <button type="button" onClick={() => setSelected({ groupId: actions.addGroup("service", g.id).id, itemId: null })} className={addLink}>
                  <FolderPlus size={12} /> {t("tree.addNested")}
                </button>
              )}
            </div>}
            {/* as in homepage, nested groups come after the services */}
            <GroupList parent={g.id}>{board.groupsIn(g.id).map(renderGroup)}</GroupList>
          </div>
        )}
      </SortableBox>
    );
  };

  return (
    <div className="p-2">
      {!cfg.groups.length && <Empty>{t("tree.empty")}</Empty>}
      <GroupList>{board.groupsIn().map(renderGroup)}</GroupList>
    </div>
  );
}

/* ----------------------------------------------------- Einstellungskategorien */

/** Pages of the areas `design` (what is seen) and `set` (how the page works): id, text key and in a longer list the heading above */
interface Category { id: string; key: string; area: "design" | "set"; group?: string }
export const SETTING_CATEGORIES: Category[] = [
  { area: "design", id: "templates", key: "sec.templates" },
  { area: "design", id: "layout", key: "sec.layout" },
  { area: "design", id: "look", key: "sec.look" },
  { area: "design", id: "background", key: "sec.background" },
  { area: "design", id: "images", key: "sec.images" },
  { area: "design", id: "css", key: "tab.code" },
  { area: "set", group: "set.page", id: "general", key: "sec.general" },
  { area: "set", group: "set.page", id: "behavior", key: "sec.behavior" },
  { area: "set", group: "set.page", id: "quicklaunch", key: "sec.quicklaunch" },
  { area: "set", group: "set.connections", id: "docker", key: "sec.dockerServers" },
  { area: "set", group: "set.connections", id: "proxmox", key: "sec.proxmoxNodes" },
  { area: "set", group: "set.connections", id: "kubernetes", key: "sec.kubernetes" },
  { area: "set", group: "set.connections", id: "providers", key: "sec.providers" },
  { area: "set", group: "set.system", id: "log", key: "sec.log" },
];
export const areaTitle = (area: string) => (area === "design" ? "tab.design" : "tab.global");
export const areaOf = (id: string) => SETTING_CATEGORIES.find((c) => c.id === id)?.area ?? "set";
export function useSettingCategories() {
  const server = useAuth().mode === "server";
  return SETTING_CATEGORIES.filter(({ id }) => !SERVER_ONLY.has(id) || server);
}

function SettingsList() {
  const t = useT();
  const { nav, settingsCat, setSettingsCat } = useEditor();
  const list = useSettingCategories().filter((c) => c.area === nav);
  return (
    <>
      <ListHeader title={t(areaTitle(nav))} />
      <div className="flex-1 overflow-y-auto pb-2">
        {[...new Set(list.map((c) => c.group))].map((group) => (
          <section key={group ?? ""} aria-label={group && t(group)} className={group && "border-b border-line-soft"}>
            {group && <h3 className={AREA_BAR}>{t(group)}</h3>}
            <ul className={group ? "p-2" : "px-2 pt-2"}>
              {list.filter((c) => c.group === group).map(({ id, key }) => (
                <li key={id}>
                  <button type="button" onClick={() => setSettingsCat(id)} aria-current={settingsCat === id ? "true" : undefined}
                    className={`w-full flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm text-left ${settingsCat === id ? "bg-sky-500/15 text-sky-300" : "hover:bg-slate-800"}`}>
                    <span className="min-w-0">
                      {t(key)}
                      <span className="mt-0.5 block text-[0.8125rem] font-normal leading-snug text-muted">{t(`${key}.desc`)}</span>
                    </span>
                    <ChevronRight size={15} className="shrink-0 text-slate-500" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

/* --------------------------------------------------------------- Info-Widgets */

function InfoList() {
  const t = useT();
  const ask = useConfirm();
  const { cfg, setCfg, infoSel, setInfoSel } = useEditor();
  const add = useAddInfo();
  const list = cfg.infoWidgets;
  const left = list.filter((w) => !RIGHT_ALIGNED_INFO.includes(w.type));
  const right = list.filter((w) => RIGHT_ALIGNED_INFO.includes(w.type));
  const both = left.length > 0 && right.length > 0; // with one side only there is nothing to explain
  const setList = (fn: (ws: InfoWidget[]) => InfoWidget[]) => setCfg((c) => ({ ...c, infoWidgets: fn(c.infoWidgets) }));
  return (
      <div className="pb-2">
        {!list.length && (
          <div className="m-3 rounded-lg border border-dashed border-line px-4 py-6 text-center">
            <p className="text-sm font-medium text-fg">{t("info.emptyTitle")}</p>
            <p className="mx-auto mt-1.5 max-w-xs text-[0.8125rem] leading-snug text-muted">{t("info.empty")}</p>
            <p className="mt-3 text-[0.8125rem] text-muted">{t("info.emptyTry")}</p>
            <div className="mt-1.5 flex flex-wrap justify-center gap-1.5">
              {["datetime", "openweathermap", "search"].map((type) => (
                <button key={type} type="button" onClick={() => add(type)}
                  className="rounded-full border border-line bg-sunken px-3 py-1 text-[0.8125rem] text-fg hover:border-accent">+ {infoLabel(type)}</button>
              ))}
            </div>
          </div>
        )}
        {both && (
          <div className="flex items-center justify-between gap-3 px-3 pt-2">
            <Hint>{t("info.sides")}</Hint>
            <DocLink href="https://gethomepage.dev/configs/info-widgets/" />
          </div>
        )}
        {([["info.sideLeft", left], ["info.sideRight", right]] as const).map(([key, ws]) => ws.length > 0 && (
          <section key={key}>
            <h3 className={cx(AREA_BAR, "m-2 rounded-md")}>{t(key)}{both && ws === right && <> <span className="ml-1 text-[0.8125rem] font-normal text-muted">{t("info.sideRightHint")}</span></>}</h3>
            <SortableList ids={ws.map((w) => w.id)} nameOf={(id: string) => infoLabel(list.find((w) => w.id === id)?.type || id)}
              onReorder={(from: number, to: number) => setList((all) => reorderSubset(all, ws.map((w) => w.id), from, to))}>
              <ul className="px-2">
                {ws.map((w) => (
                  <SortableBox as="li" key={w.id} id={w.id} type="widget" className={`group relative flex items-center rounded-md ${infoSel === w.id ? "bg-sky-500/15 text-sky-300" : "hover:bg-slate-800"}`}>
                    <DragHandle className="p-1.5 text-slate-500 hover:text-slate-200 opacity-60 group-hover:opacity-100 focus-visible:opacity-100 rounded"><GripVertical size={14} /></DragHandle>
                    <button type="button" onClick={() => setInfoSel(w.id)} aria-current={infoSel === w.id ? "true" : undefined} className="flex flex-1 min-w-0 items-center gap-2 px-1.5 py-1.5 text-left text-sm"><InfoIcon type={w.type} /><span className="truncate">{infoLabel(w.type)}</span></button>
                    <span className={rowActions}>
                      <IconButton size="sm" label={t("tip.deleteItem")} onClick={async () => {
                        const ok = await ask({ title: t("confirm.title"), message: t("confirm.deleteWidget", { name: infoLabel(w.type) }), confirmLabel: t("confirm.delete"), cancelLabel: t("confirm.cancel") });
                        if (ok) { setList((ws) => ws.filter((x) => x.id !== w.id)); if (infoSel === w.id) setInfoSel(null); }
                      }}><Trash2 size={14} className="text-rose-400" /></IconButton>
                    </span>
                  </SortableBox>
                ))}
              </ul>
            </SortableList>
          </section>
        ))}
      </div>
  );
}

/* -------------------------------------------------------------------- CSS/JS */

const CSS_FILES = [{ file: "custom.css", key: "customCss" }, { file: "custom.js", key: "customJs" }] as const;
function CodePanel() {
  const t = useT();
  const { cfg, setCfg, setSettingsCat } = useEditor();
  const [{ file, key }, setFile] = useState<(typeof CSS_FILES)[number]>(CSS_FILES[0]);
  return (
    <>
      <PanelHeader title={t("tab.code")} subtitle={t("tab.design")} files={[file]} onClose={() => setSettingsCat(null)} />
      <div className="flex-1 flex flex-col p-4 min-h-0">
        <div className="mb-3"><Segmented label={t("css.files")} value={file} onChange={(v) => setFile(CSS_FILES.find((f) => f.file === v)!)} options={CSS_FILES.map((f) => ({ value: f.file, text: f.file, title: f.file }))} /></div>
        <Hint className="mb-2">{t("panel.codeIntro")}</Hint>
        <textarea key={file} aria-label={file} value={cfg[key]} onChange={(e) => setCfg((c) => ({ ...c, [key]: e.target.value }))}
          className={`${textareaCls} flex-1 min-h-[12rem] p-3`} />
        <p className="mt-2 text-[0.8125rem] text-muted">{t("code.hint")}</p>
      </div>
    </>
  );
}

/* ----------------------------------------------------------- Listenspalte */

/* Without a stored width (ui.listRem) the column sizes itself to the longest title, limited to 15-32 rem;
   after dragging, the chosen width applies. A double click on the divider restores the automatic sizing. */
const LIST_MIN = 12, LIST_MAX = 48;

export function ListColumn() {
  const t = useT();
  const { nav, ui } = useEditor();
  const style = ui.listRem ? { width: `${ui.listRem}rem` } : { width: "max-content", minWidth: "15rem", maxWidth: "min(32rem, 30vw)" };
  return (
    <section data-guide="structure" aria-label={t(NAV.find(([k]) => k === nav)?.[1] ?? "nav.areas")} style={style} className="shrink-0 max-[639px]:!w-full max-[639px]:!min-w-0 max-[639px]:!max-w-full max-[639px]:flex-[2_1_0%] max-[639px]:border-b border-r border-line-soft bg-surface flex flex-col min-h-0">
      {nav === "dash" && <StructureTree />}
      {(nav === "design" || nav === "set") && <SettingsList />}
      {nav === "backups" && <BackupList />}
    </section>
  );
}

/** Divider to the right of the list column; must directly follow the column. */
export function ListResizer() {
  const t = useT();
  const { ui, setUi } = useEditor();
  const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const clamp = (v: number) => Math.min(LIST_MAX, Math.max(LIST_MIN, v));
  const start = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const col = e.currentTarget.previousElementSibling;
    const startX = e.clientX;
    const startW = (col ? col.getBoundingClientRect().width : 17 * rem()) / rem();
    const onMove = (ev: MouseEvent) => setUi({ listRem: clamp(startW + (ev.clientX - startX) / rem()) });
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      document.body.style.userSelect = "";
    };
    document.body.style.userSelect = "none";
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  };
  const step = (d: number) => setUi({ listRem: clamp((ui.listRem || 17) + d) });
  return (
    <div role="separator" aria-orientation="vertical" aria-valuenow={Math.round(ui.listRem || 17)} aria-valuemin={LIST_MIN} aria-valuemax={LIST_MAX}
      aria-label={t("ui.dragHint")} title={t("ui.dragHint")} tabIndex={0} onMouseDown={start} onDoubleClick={() => setUi({ listRem: null })}
      onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); step(-2); } if (e.key === "ArrowRight") { e.preventDefault(); step(2); } }}
      className="w-1 shrink-0 cursor-col-resize bg-slate-800 hover:bg-sky-600 focus-visible:bg-sky-600 transition-colors" />
  );
}

/* ------------------------------------------------------------ Detail-Panel */

export function DetailPanel() {
  const t = useT();
  const { nav, cfg, setCfg, setSettings, setGroups, patchGroup, patchItem, selected, setSelected, showGuide, ui, settingsCat, setSettingsCat, infoSel, setInfoSel } = useEditor();
  let content: ReactNode = null;

  if (nav === "dash") {
    const g = selected ? cfg.groups.find((x) => x.id === selected.groupId) : undefined;
    const it = g && selected && selected.itemId ? itemsOf(g).find((x) => x.id === selected.itemId) : null;
    const w = cfg.infoWidgets.find((x) => x.id === infoSel);
    if (w) {
      content = (
        <>
          <PanelHeader title={infoLabel(w.type)} subtitle={t("info.bar")} files={["widgets.yaml"]} onClose={() => setInfoSel(null)} />
          <div className="flex-1 overflow-y-auto p-4">
            <InfoWidgetEditor key={w.id} w={w} patch={(p: Partial<InfoWidget>) => setCfg((c) => ({ ...c, infoWidgets: c.infoWidgets.map((x) => (x.id === w.id ? { ...x, ...p } : x)) }))} />
          </div>
        </>
      );
    } else if (g && it) {
      content = (
        <>
          <PanelHeader title={it.name || t("item.unnamed")} subtitle={pathOf(cfg.groups, g)} files={[fileOfItem(g)]} onClose={() => setSelected(null)}
            icon={it.icon ? <ServiceIcon icon={it.icon} name={it.name} size={28} iconStyle={cfg.settings.iconStyle} /> : null} />
          <div className="flex-1 overflow-y-auto p-4">
            {g.kind === "service"
              ? <ServiceForm key={it.id} service={it as Service} onChange={(p: Partial<Service>) => patchItem(g.id, it.id, p)} />
              : <BookmarkForm key={it.id} bookmark={it as Bookmark} onChange={(p: Partial<Bookmark>) => patchItem(g.id, it.id, p)} />}
          </div>
        </>
      );
    } else if (g) {
      content = (
        <>
          <PanelHeader title={g.name || t("item.unnamed")} subtitle={t("detail.groupIn", { count: g.items.length })} files={filesOfGroup(g)} onClose={() => setSelected(null)}
            icon={g.icon ? <ServiceIcon icon={g.icon} name={g.name} size={28} iconStyle={cfg.settings.iconStyle} fallback={null} /> : null} />
          <div className="flex-1 overflow-y-auto p-4"><GroupForm key={g.id} group={g} cfg={cfg} onChange={(p: Partial<Group>) => patchGroup(g.id, p)} onRenamed={() => setGroups((gs) => joinLayout(gs, g.id))} onNest={(parent) => setGroups((gs) => nestGroup(gs, g.id, parent))} /></div>
        </>
      );
    } else content = (
      <Empty>
        {t("detail.none")}
        {!ui.tourSeen && (
          <p className="mt-4">{t("guide.newHere")} <button type="button" onClick={() => showGuide({ mode: "tour", step: 0 })} className="rounded font-medium text-accent hover:underline">{t("guide.startTour")}</button></p>
        )}
      </Empty>
    );
  } else if (nav === "design" || nav === "set") {
    const cat = SETTING_CATEGORIES.find(({ id }) => id === settingsCat);
    content = cat?.id === "css" ? <CodePanel /> : cat ? (
      <>
        <PanelHeader title={t(cat.key)} subtitle={t(areaTitle(nav))} files={filesOfCategory(settingsCat)} onClose={() => setSettingsCat(null)} />
        <div className="flex-1 overflow-y-auto p-4"><GlobalPanel cfg={cfg} setCfg={setCfg} setSettings={setSettings} category={settingsCat} /></div>
      </>
    ) : <Empty>{t("settings.pick")}</Empty>;
  } else if (nav === "backups") {
    content = <BackupDetail />;
  }

  /* Nothing selected: only the hint is shown, so the preview keeps the space */
  const slim = isValidElement(content) && content.type === Empty;
  return (
    <section data-guide="form" aria-label={t("detail.title")} style={{ ["--pw" as string]: `${slim ? 14 : ui.panelRem}rem` }}
      className={cx("w-[min(var(--pw),34vw)] max-[899px]:w-[min(var(--pw),calc(100vw_-_22rem))] shrink-0 max-[899px]:min-w-0 border-r border-line-soft bg-surface flex flex-col min-h-0 [container-type:inline-size]",
        "max-[639px]:w-full", slim ? "max-[639px]:flex-none" : "max-[639px]:flex-[3_1_0%]")}>
      {content}
    </section>
  );
}

/* ------------------------------------------------------------------ Trenner */

export function PanelResizer() {
  const t = useT();
  const { ui, setUi, startDrag } = useEditor();
  const step = (d: number) => setUi({ panelRem: Math.min(60, Math.max(22, ui.panelRem + d)) });
  return (
    <div role="separator" aria-orientation="vertical" aria-valuenow={Math.round(ui.panelRem)} aria-valuemin={22} aria-valuemax={60}
      aria-label={t("ui.dragHint")} title={t("ui.dragHint")} tabIndex={0} onMouseDown={startDrag}
      onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); step(-2); } if (e.key === "ArrowRight") { e.preventDefault(); step(2); } }}
      className="w-1.5 shrink-0 cursor-col-resize bg-slate-800 hover:bg-sky-600 focus-visible:bg-sky-600 transition-colors" />
  );
}
