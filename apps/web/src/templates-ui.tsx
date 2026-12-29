// Templates: arrangements and designs (gallery with live miniatures), trying one in the preview and applying it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Bookmark as BookmarkIcon, Clapperboard, Cloud, Cpu, Ellipsis, Film, House, LayoutGrid, MemoryStick, Music, Plus, Server, Shield, Tv } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { ARRANGEMENTS, DESIGN_TEMPLATES, applyArrangement, applyLook, applyTemplate, lookOf, tabsOf, templateCssId } from '@hpe/core';
import type { Arrangement, Config, DesignTemplate, OwnTemplate, Translate } from '@hpe/core';
import { useEditor, useT } from './context';
import { BookmarkTile, DashFrame, DashPage, ServiceTile, groupColumns, headClass } from './dashboard';
import { Hint, HeadText } from './forms-ui';
import { TemplateNameDialog, imageName, isSaved } from './own-templates';
import { Button, Dialog, IconButton, MenuItem, MenuRule, Popover, Switch, cx, useConfirm } from './ui';

/** Design or arrangement shown in the preview but not applied: it is not part of the configuration, so nothing of it is saved */
export type Trial = { id: string; keep: boolean } | { arrange: Arrangement } | { own: OwnTemplate };
export const applyTrial = (cfg: Config, trial: Trial, t: Translate): Config => ("arrange" in trial ? applyArrangement(cfg, trial.arrange, { service: t("arr.tab.services"), bookmark: t("arr.tab.bookmarks") }) : "own" in trial ? applyLook(cfg, trial.own.look) : applyTemplate(cfg, trial.id, trial.keep));

/* ---- Miniature ---- */

type Sample = [name: string, note: string, icon: LucideIcon, color: string, blocks?: Array<[string, string]>];
const SAMPLE: Array<[string, Sample[]]> = [
  ["Media", [["Jellyfin", "Streaming", Clapperboard, "#a78bfa", [["212", "Films"], ["48", "Series"], ["9", "Users"]]], ["Navidrome", "Music", Music, "#38bdf8", [["1310", "Albums"], ["64", "GB"]]]]],
  ["Home", [["Home Assistant", "Lights", House, "#22d3ee", [["7", "On"], ["21°", "Inside"]]], ["Cameras", "Garden", Film, "#f87171"]]],
  ["Cloud", [["Nextcloud", "Files", Cloud, "#60a5fa", [["1.2", "TB"], ["3", "Active"]]], ["Television", "Live", Tv, "#fbbf24"]]],
  ["Network", [["AdGuard", "DNS", Shield, "#4ade80", [["38k", "Queries"], ["12 %", "Blocked"]]], ["Proxmox", "Host", Server, "#fb923c"]]],
];
const MARKS = ["GitHub", "Wiki", "News", "Maps", "Mail", "Radio"];

function SampleDashboard({ cfg }: { cfg: Config }) {
  const s = cfg.settings;
  const icons = s.bookmarksStyle === "icons";
  const basis = (kind: "service" | "bookmark") => ({ ["--hp-basis" as string]: `${100 / groupColumns(1280, kind, s)}%` });
  return (
    <DashFrame look={cfg}>
      <DashPage fullWidth={s.fullWidth}>
        <div id="information-widgets" className={headClass(s)}>
          <div id="widgets-wrap">
            <div className="widget-container" style={{ width: "auto" }}><div className="hp-resources">
              {([[Cpu, "9 %", "CPU"], [MemoryStick, "11 GB", "RAM"]] as Array<[LucideIcon, string, string]>).map(([Icon, value, label]) => (
                <div key={label} className="information-widget-resource"><Icon size={20} /><div className="hp-res"><div><span className="resource-value">{value}</span><span>{label}</span></div><div className="resource-usage" /></div></div>
              ))}
            </div></div>
            <div className="widget-container information-widget-search" style={{ width: "auto" }}><div className="hp-search-box"><input type="text" readOnly tabIndex={-1} value="" placeholder="…" /></div></div>
            <div className="widget-container" style={{ width: "auto" }}><span className="tabular-nums" style={{ fontSize: 18 }}>10:42</span></div>
          </div>
        </div>
        <div id="layout-groups">
          {SAMPLE.map(([name, items]) => (
            <div key={name} className="services-group" style={basis("service")}>
              <div className="hp-group-head"><div className="service-group-icon"><LayoutGrid size={28} /></div><h2 className="service-group-name">{name}</h2></div>
              <ul className={cx("services-list", s.useEqualHeights && "hp-equal")}>
                {items.map(([n, note, Icon, color, blocks]) => (
                  <li key={n} className="service"><ServiceTile name={n} description={note} dots={s.statusStyle === "dot"} blocks={blocks ? [blocks] : []}
                    tags={[{ kind: "ping", text: s.statusStyle === "basic" ? "up" : "12 ms" }]} icon={<Icon size={32} color={color} />} /></li>
                ))}
              </ul>
            </div>
          ))}
          {MARKS.map((name) => (
            <div key={name} className="bookmark-group" style={basis("bookmark")}>
              <div className="hp-group-head"><h2 className="bookmark-group-name">{name}</h2></div>
              <ul className={cx("bookmark-list", icons && "hp-icons")}><li className="bookmark"><BookmarkTile name={name} iconOnly={icons} icon={<BookmarkIcon size={icons ? 28 : 18} />} /></li></ul>
            </div>
          ))}
        </div>
      </DashPage>
    </DashFrame>
  );
}

/** The sample dashboard laid out for 1280 px and shrunk to the card. `inert`: a picture, nothing in it can be reached. */
function Miniature({ cfg }: { cfg: Config }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 1280));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const size: CSSProperties = { width: 1280, height: 800, transform: `scale(${scale})`, transformOrigin: "0 0" };
  return <div ref={ref} aria-hidden="true" {...{ inert: "" }} className="relative aspect-[16/10] overflow-hidden rounded-md">{scale > 0 && <div style={size}><SampleDashboard cfg={cfg} /></div>}</div>;
}

function Card({ shown, name, active, onPick, menu, children }: { shown: Config; name: string; active: boolean; onPick: () => void; menu?: ReactNode; children: ReactNode }) {
  const t = useT();
  const picture = useMemo(() => <Miniature cfg={shown} />, [shown]);
  return (
    <li className="min-w-0">
      <div className={cx("relative rounded-lg border p-1 transition-colors focus-within:ring-2 focus-within:ring-accent", active ? "border-accent ring-2 ring-accent" : "border-line hover:border-accent")}>
        {picture}
        <button type="button" onClick={onPick} aria-pressed={active} aria-label={t("tpl.try", { name })} className="absolute inset-0 rounded-lg" />
      </div>
      <div className="mt-1.5 flex items-start gap-1">
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <p className="text-sm font-medium text-fg">{name}</p>
          <p className="text-[0.8125rem] leading-snug text-muted">{children}</p>
        </div>
        {menu}
      </div>
    </li>
  );
}

function TemplateCard({ tpl, cfg, keep, active, onPick }: { tpl: DesignTemplate; cfg: Config; keep: boolean; active: boolean; onPick: () => void }) {
  const t = useT();
  const { settings, background, customCss } = cfg;
  const shown = useMemo(() => applyTemplate(cfg, tpl.id, keep), [settings, background, customCss, tpl.id, keep]);
  return (
    <Card shown={shown} name={t(`tpl.${tpl.id}.name`)} active={active} onPick={onPick}>
      {t(`tpl.${tpl.id}.desc`)}
      {tpl.source && <> {t("tpl.basedOn")} <a href={tpl.source[1]} target="_blank" rel="noreferrer" className="text-accent underline">{tpl.source[0]}</a></>}
    </Card>
  );
}

function OwnCard({ tpl, cfg, active, onPick, onRename }: { tpl: OwnTemplate; cfg: Config; active: boolean; onPick: () => void; onRename: () => void }) {
  const t = useT();
  const ask = useConfirm();
  const { own, setTrial } = useEditor();
  const { settings, background, customCss } = cfg;
  const shown = useMemo(() => applyLook(cfg, tpl.look), [settings, background, customCss, tpl.look]);
  const { name } = tpl;
  const change = async (what: "overwrite" | "delete", send: () => Promise<string>) => {
    if (!(await ask({ title: t(`own.${what}`), message: t(`own.${what}Ask`, { name }), confirmLabel: t(`own.${what}`), cancelLabel: t("confirm.cancel") }))) return;
    if (active) setTrial(null); // the preview would go on showing the old look
    const failed = await send();
    if (failed) own.setError(failed);
  };
  const image = shown.background.image;
  /* A dialog opens only once the menu has given the focus back to its button: otherwise the button takes it from the dialog */
  const next = useRef<(() => void) | null>(null);
  return (
    <Card shown={shown} name={name} active={active} onPick={onPick} menu={
      <Popover onCloseAutoFocus={() => { const go = next.current; next.current = null; if (go) setTimeout(go); }} trigger={<IconButton size="sm" label={t("own.more", { name })}><Ellipsis size={16} /></IconButton>}>
        {(close) => <>
          <MenuItem onClick={() => { next.current = () => change("overwrite", () => own.update(tpl.id, { look: lookOf(cfg, tpl.look.customCss !== undefined) }, t("own.overwritten", { name }))); close(); }}>{t("own.overwrite")}</MenuItem>
          <MenuItem onClick={() => { next.current = onRename; close(); }}>{t("own.rename")}</MenuItem>
          <MenuRule />
          <MenuItem className="!text-danger" onClick={() => { next.current = () => change("delete", () => own.remove(tpl.id, t("own.deleted", { name }))); close(); }}>{t("own.delete")}</MenuItem>
        </>}
      </Popover>
    }>{image ? imageName(image) : t("own.noImage")}</Card>
  );
}

/** Section "My templates". They are kept on the server, so it is missing without one. */
function OwnTemplates({ cfg }: { cfg: Config }) {
  const t = useT();
  const { own, trial } = useEditor();
  const tryOut = useTry();
  const [naming, setNaming] = useState<{ rename?: OwnTemplate } | null>(null);
  useEffect(() => { own.refresh(); }, []); // another window may have saved one
  return (
    <section className="mb-5 border-b border-line-soft pb-6">
      <h3><HeadText>{t("own.title")}</HeadText></h3>
      <Hint className="mb-3">{t("own.hint")}</Hint>
      <Button size="sm" onClick={() => setNaming({})}><Plus size={14} aria-hidden="true" />{t("own.saveNow")}</Button>
      {own.error && <p role="alert" className="mt-3 rounded-md border border-danger/50 px-3 py-2 text-sm text-danger">{own.error}</p>}
      <p role="status" className="mt-2 text-[0.8125rem] text-success empty:hidden">{own.notice}</p>
      {own.list.length > 0 && (
        <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-4 gap-y-5">
          {own.list.map((tpl) => <OwnCard key={tpl.id} tpl={tpl} cfg={cfg} active={!!trial && "own" in trial && trial.own.id === tpl.id} onPick={() => tryOut({ own: tpl })} onRename={() => setNaming({ rename: tpl })} />)}
        </ul>
      )}
      <TemplateNameDialog open={!!naming} rename={naming?.rename} onClose={() => setNaming(null)} />
    </section>
  );
}

function Gallery({ cfg, keep, active, onPick, columns }: { cfg: Config; keep: boolean; active: string | null; onPick: (id: string) => void; columns: string }) {
  const t = useT();
  const part = (title: string, hint: string, list: DesignTemplate[]) => (
    <section className="mb-6">
      <h3><HeadText>{title}</HeadText></h3>
      <Hint className="mb-3">{hint}</Hint>
      <ul className={`grid gap-x-4 gap-y-5 ${columns}`}>
        {list.map((tpl) => <TemplateCard key={tpl.id} tpl={tpl} cfg={cfg} keep={keep} active={active === tpl.id} onPick={() => onPick(tpl.id)} />)}
      </ul>
    </section>
  );
  return (
    <>
      {part(t("tpl.withCss"), t("tpl.withCssHint"), DESIGN_TEMPLATES.filter((x) => x.css))}
      {part(t("tpl.plain"), t("tpl.plainHint"), DESIGN_TEMPLATES.filter((x) => !x.css))}
    </>
  );
}

/** Puts a template on trial and brings the preview into view */
function useTry() {
  const { setTrial, setUi } = useEditor();
  return (trial: Trial) => {
    setTrial(trial);
    setUi({ mainView: "preview", ...(matchMedia("(max-width: 899px)").matches ? { collapsed: true } : {}) });
  };
}

/* ---- Arrangements ---- */

/** Blocks of each picture on a ground of 160 x 90: x, y, width, height and `strong` for bookmarks and the chosen tab */
type Block = [x: number, y: number, w: number, h: number, strong?: boolean];
const across = (n: number, y: number, h: number, strong?: boolean): Block[] => Array.from({ length: n }, (_, i) => [8 + (i * 148) / n, y, 148 / n - 4, h, strong]);
const tabRow = (n: number) => across(n, 8, 9).map(([x, y, w, h], i): Block => [x, y, w, h, i === 0]);
const SKETCH: Record<Arrangement, Block[]> = {
  dense: [...across(6, 8, 14), ...across(3, 28, 14), ...across(5, 48, 14), ...across(6, 68, 14, true)],
  showcase: [...across(2, 8, 18), ...across(2, 30, 18), ...[58, 70].flatMap((y) => [...across(4, y, 9).slice(0, 3), ...across(4, y, 9, true).slice(3)])],
  split: [...tabRow(2), ...across(3, 25, 16), ...across(3, 45, 16), ...across(2, 69, 13)],
  tabs: [...tabRow(4), ...across(2, 25, 16), ...across(2, 45, 16), ...across(3, 69, 13, true)],
  dock: [...across(12, 8, 8, true), ...across(3, 26, 16), ...[50, 62, 74].flatMap((y) => across(3, y, 8))],
};

/** Settings page "Arrangement": ready-made ones and below them the single settings */
export function ArrangementPanel({ children }: { children: ReactNode }) {
  const t = useT();
  const { trial } = useEditor();
  const show = useTry();
  const active = trial && "arrange" in trial ? trial.arrange : null;
  return (
    <>
      <h3 id="arrangements" tabIndex={-1} className="scroll-mt-4 outline-none"><HeadText>{t("arr.title")}</HeadText></h3>
      <Hint className="mb-3">{t("arr.hint")}</Hint>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-4 gap-y-5">
        {ARRANGEMENTS.map((id) => (
          <li key={id} className="min-w-0">
            <button type="button" onClick={() => show({ arrange: id })} aria-pressed={active === id} aria-label={t("tpl.try", { name: t(`arr.${id}.name`) })}
              className={cx("block w-full rounded-lg border bg-sunken p-1 text-fg transition-colors", active === id ? "border-accent ring-2 ring-accent" : "border-line hover:border-accent")}>
              <svg viewBox="0 0 160 90" aria-hidden="true" className="block w-full">
                {SKETCH[id].map(([x, y, width, height, strong], i) => <rect key={i} x={x} y={y} width={width} height={height} rx={2.5} className={strong ? "fill-accent" : "fill-current opacity-30"} />)}
              </svg>
            </button>
            <p className="mt-1.5 text-sm font-medium text-fg">{t(`arr.${id}.name`)}</p>
            <p className="text-[0.8125rem] leading-snug text-muted">{t(`arr.${id}.desc`)}</p>
          </li>
        ))}
      </ul>
      <h3 className="mt-7"><HeadText>{t("arr.fine")}</HeadText></h3>
      {/* the preview shows the arrangement on trial, the settings those of the configuration */}
      {active && <Hint>{t("arr.fineLocked")}</Hint>}
      <fieldset disabled={!!active} className={cx("mt-3 min-w-0", active && "pointer-events-none opacity-50")}>{children}</fieldset>
    </>
  );
}

/** Settings page "Templates" */
export function TemplatesPanel({ cfg }: { cfg: Config }) {
  const t = useT();
  const { trial, setTrial, own } = useEditor();
  const tryOut = useTry();
  const [large, setLarge] = useState(false);
  const design = trial && "id" in trial ? trial : null;
  const [keepImage, setKeepImage] = useState(design?.keep ?? true);
  const keep = keepImage && !!cfg.background.image;
  const pick = (id: string) => { tryOut({ id, keep }); setLarge(false); };
  const gallery = (columns: string) => <Gallery cfg={cfg} keep={keep} active={design?.id ?? null} onPick={pick} columns={columns} />;
  return (
    <>
      {own.enabled && <><OwnTemplates cfg={cfg} /><h3 className="mb-3"><HeadText>{t("own.ready")}</HeadText></h3></>}
      <div className="mb-4 flex flex-wrap items-center gap-2"><Button size="sm" onClick={() => setLarge(true)}><LayoutGrid size={14} aria-hidden="true" />{t("tpl.large")}</Button></div>
      {cfg.background.image && <Switch checked={keepImage} label={t("tpl.keep")} hint={t("tpl.keepHint")} onCheckedChange={(v) => { setKeepImage(v); if (design) setTrial({ ...design, keep: v }); }} />}
      {!large && gallery("grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))]")}
      <Dialog open={large} onOpenChange={setLarge} title={t("sec.templates")} description={t("tpl.dialogHint")} size="xl">{gallery("sm:grid-cols-2 lg:grid-cols-3")}</Dialog>
    </>
  );
}

/** Designs that set the place of groups or cards in their CSS win over an arrangement */
const PLACES = /\.services-list\s*\{|flex-basis/;

/** Above the preview while a template is on trial */
export function TrialBar() {
  const t = useT();
  const { cfg, trial, setTrial, setCfg, own } = useEditor();
  const [naming, setNaming] = useState(false);
  const ownCss = templateCssId(cfg.customCss);
  const arrange = trial && "arrange" in trial ? trial.arrange : null;
  const mine = trial && "own" in trial ? own.list.find((x) => x.id === trial.own.id) ?? trial.own : null; // from the list: it may have been renamed
  const name = arrange ? t(`arr.${arrange}.name`) : mine ? mine.name : trial && "id" in trial ? t(`tpl.${trial.id}.name`) : "";
  const css = mine?.look.customCss;
  const unsaved = !!mine && !isSaved(cfg, own.list);
  const notes = arrange
    ? [tabsOf(cfg.groups).length > 0 && t("arr.tabs"), PLACES.test(cfg.customCss) && t("arr.css")]
    : css !== undefined
      ? [cfg.customCss.trim() && css !== cfg.customCss && t("own.replacesCss")]
      : [ownCss && t("tpl.replaces", { name: t(`tpl.${ownCss}.name`) })];
  return (
    <div role="status">
      {trial && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-2">
          <div className="min-w-0 flex-1 basis-60">
            <p className="text-sm text-fg"><strong>{name}</strong> – {t("tpl.trial")}</p>
            {notes.filter(Boolean).map((note) => <p key={String(note)} className="text-[0.8125rem] text-muted">{note}</p>)}
          </div>
          <div className="flex flex-wrap gap-2">
            {unsaved && <Button size="sm" onClick={() => setNaming(true)}>{t("own.keepNow")}</Button>}
            <Button size="sm" onClick={() => setTrial(null)}>{t("tpl.discard")}</Button>
            <Button size="sm" variant="primary" onClick={() => { setCfg((c) => applyTrial(c, trial, t)); setTrial(null); }}>{t("tpl.apply")}</Button>
          </div>
        </div>
      )}
      <TemplateNameDialog open={naming} onClose={() => setNaming(false)} />
    </div>
  );
}
