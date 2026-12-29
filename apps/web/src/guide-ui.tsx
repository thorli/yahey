// Help inside YAHEY!: the overview labels the whole editor at once, the tour walks through its areas step by step.
import React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useEditor, useT } from "./context";
import type { UiState } from "./context";
import { arrange, cardWidth, LABELS, NARROW, placeCard, shrink } from "./guide-layout";
import type { Box, LabelId, Line } from "./guide-layout";
import { Button, Dialog, IconButton } from "./ui";

export type Guide = { mode: "overview" } | { mode: "tour"; step: number };

/* The tour follows the work: edit, check, publish, get an older state back.
   at: data-guide of what is lit; view: tab of the main area that has to be open, its tab gets a frame */
interface Step { id: string; at: string; view?: "code" | "diff" | "check" }
interface Section { title: string; nav: string; steps: Step[] }
const list = (id: string): Step => ({ id, at: "structure" }), form = (id: string): Step => ({ id, at: "form" });
const SECTIONS: Section[] = [
  { title: "nav.dashboard", nav: "dash", steps: [list("structure"), form("form"), { id: "preview", at: "preview" }] },
  { title: "tab.design", nav: "design", steps: [list("designList"), form("designForm")] },
  { title: "tab.global", nav: "set", steps: [list("setList"), form("setForm")] },
  { title: "publish.button", nav: "dash", steps: [{ id: "yaml", at: "main", view: "code" }, { id: "changes", at: "main", view: "diff" }, { id: "check", at: "main", view: "check" }, { id: "export", at: "main", view: "code" }, { id: "publish", at: "publish" }] },
  { title: "nav.backups", nav: "backups", steps: [list("backupsList"), form("backupsForm")] },
  { title: "header.help", nav: "dash", steps: [{ id: "help", at: "help" }] },
];
const NEEDS_SERVER = ["publish", "backupsList", "backupsForm"];

/** All steps in order. next = first step of the following section */
export function tourSteps(server: boolean) {
  const sections = SECTIONS.map((s) => ({ ...s, steps: s.steps.filter((x) => (server ? x.id !== "export" : !NEEDS_SERVER.includes(x.id))) })).filter((s) => s.steps.length);
  let end = 0;
  return sections.flatMap((s) => { end += s.steps.length; const next = end; return s.steps.map((x) => ({ ...x, title: s.title, nav: s.nav, next })); });
}

const isNarrow = () => window.innerWidth < NARROW;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const find = (at: string) => document.querySelector<HTMLElement>(`[data-guide="${at}"]`);
const boxOf = (e: Element): Box => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };

type Pages = Record<string, string | null>;
/** The first page of each area with pages. The tour explains these. */
export const FIRST_PAGES: Pages = { design: "templates", set: "general" };

/** Opens and closes the guide. It switches areas, pages and views, and puts back what was open before. */
export function useGuide({ nav, setNav, pages, setPages, ui, setUi, server }: {
  nav: string; setNav: (nav: string) => void; pages: Pages; setPages: (pages: Pages) => void; ui: UiState; setUi: (patch: Partial<UiState>) => void; server: boolean;
}) {
  const [guide, set] = React.useState<Guide | null>(null);
  const now = { nav, pages, view: { mainView: ui.mainView, collapsed: ui.collapsed } };
  const current = React.useRef(now);
  current.current = now; // the command palette keeps an older showGuide
  const before = React.useRef(now);
  const show = (g: Guide) => {
    if (!guide) before.current = current.current;
    if (g.mode === "tour") {
      const s = tourSteps(server)[g.step];
      setNav(s.nav);
      setPages(FIRST_PAGES);
      setUi({ mainView: s.view ?? "preview", collapsed: isNarrow() && (s.at === "main" || s.at === "preview"), tourSeen: true });
    } else if (!isNarrow()) { setNav("dash"); setUi({ mainView: "preview", collapsed: false }); }
    set(g);
  };
  /** to: a label of the overview, its place stays open */
  const close = (to?: LabelId) => {
    const { nav: area, pages: open, view } = before.current;
    const column = to === "structure" || to === "form", main = to === "preview" || to === "views";
    setNav(column || main ? "dash" : area);
    setPages(open);
    setUi({ ...view, ...(to === "preview" && { mainView: "preview" }), ...(column && { collapsed: false }), ...(main && isNarrow() && { collapsed: true }) });
    set(null);
  };
  return { guide, showGuide: show, closeGuide: close };
}

export function GuideView() {
  const { guide, closeGuide } = useEditor();
  const goTo = React.useRef<LabelId | undefined>(undefined);
  const narrow = useWindow().w < NARROW;
  const close = (to?: LabelId) => { goTo.current = to; closeGuide(to); };
  /* The menu entry that opened the guide is gone, so the focus goes to the chosen place or to the help button */
  const open = React.useRef(false);
  open.current = !!guide;
  const backTo = (e: Event) => {
    e.preventDefault();
    if (open.current) return; // from the list straight into the tour
    const at = goTo.current && find(goTo.current);
    const inside = at && (at.matches("button") ? at : at.querySelector<HTMLElement>("button:not([disabled]), input, a[href]"));
    (inside ?? find("help"))?.focus();
    goTo.current = undefined;
  };
  if (guide?.mode === "overview" && narrow) return <OverviewList close={close} backTo={backTo} />;
  return (
    <DialogPrimitive.Root open={!!guide} onOpenChange={(open) => { if (!open) close(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content aria-describedby={undefined} onCloseAutoFocus={backTo} className="fixed inset-0 z-50 overflow-hidden outline-none">
          {guide?.mode === "tour" ? <Tour step={guide.step} close={close} /> : <Overview close={close} />}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function useWindow() {
  const [size, setSize] = React.useState({ w: window.innerWidth, h: window.innerHeight });
  React.useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return size;
}

/* ------------------------------------------------------------ Tour */

const FRAME = "pointer-events-none absolute rounded-lg border-2 border-accent";
const TIP = { left: { left: -7, top: 28, transform: "rotate(-45deg)" }, right: { right: -7, top: 28, transform: "rotate(135deg)" } };

function Tour({ step, close }: { step: number; close: () => void }) {
  const t = useT();
  const { showGuide, sync } = useEditor();
  const { w, h } = useWindow();
  const steps = tourSteps(sync.enabled);
  const s = steps[step];
  const card = React.useRef<HTMLDivElement>(null), next = React.useRef<HTMLButtonElement>(null);
  const [place, setPlace] = React.useState<{ box: Box; tab: Box | null; width: number; card: ReturnType<typeof placeCard> } | null>(null);
  React.useLayoutEffect(() => {
    const at = find(s.at), tab = s.view ? document.getElementById(`main-tab-${s.view}`) : null;
    if (!at || !card.current) return;
    const measure = () => {
      const box = boxOf(at), width = cardWidth(w, box);
      card.current!.style.width = `${width}px`;
      setPlace({ box, tab: tab && boxOf(tab), width, card: placeCard(w, h, box, width, card.current!.offsetHeight) });
    };
    const watch = new ResizeObserver(measure);
    watch.observe(at); watch.observe(card.current);
    measure();
    return () => watch.disconnect();
  }, [step, w, h]);
  const shown = !!place;
  React.useEffect(() => { if (shown) next.current?.focus(); }, [shown]); // a hidden button takes no focus

  const go = (n: number) => showGuide({ mode: "tour", step: n });
  const onKey = (e: React.KeyboardEvent) => {
    const to = step + (e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0);
    if (to === step || !steps[to]) return;
    e.preventDefault(); next.current?.focus(); go(to);
  };
  const big = !!place && place.box.b - place.box.t > 120, out = big ? -2 : 5; // large areas get their frame inside, so it stays on the screen
  const last = step === steps.length - 1, side = place?.card.side;
  return (
    <div onKeyDown={onKey}>
      {place && (
        <div className="absolute rounded-[10px] border-2 border-accent transition-[left,top,width,height] duration-200 ease-out" style={{
          left: place.box.l - out, top: place.box.t - out, width: place.box.r - place.box.l + 2 * out, height: place.card.bottom - place.box.t + 2 * out,
          boxShadow: "0 0 0 2px rgb(var(--surface)), 0 0 0 9999px rgb(var(--scrim))" }} />
      )}
      {place?.tab && <div className={FRAME} style={{ left: place.tab.l + 3, top: place.tab.t + 3, width: place.tab.r - place.tab.l - 6, height: place.tab.b - place.tab.t - 6 }} />}
      <div ref={card} className="absolute rounded-xl border border-line-soft bg-surface shadow-pop" style={place ? { left: place.card.x, top: place.card.y, width: place.width } : { visibility: "hidden" }}>
        {side && <div aria-hidden="true" className="absolute h-3 w-3 border border-line-soft bg-surface [clip-path:polygon(0_0,100%_0,0_100%)]"
          style={side === "top" ? { top: -7, left: Math.max(14, Math.min(place!.width - 26, (place!.box.l + place!.box.r) / 2 - place!.card.x - 6)), transform: "rotate(45deg)" } : TIP[side]} />}
        <div className="px-4 pb-3 pt-3.5">
          <div aria-live="polite">
            <p className="pr-9 text-xs text-muted">{t(s.title)}</p>
            <DialogPrimitive.Title className="pr-9 text-[1.0625rem] font-semibold leading-6 text-fg">{t(`guide.${s.id}.title`)}</DialogPrimitive.Title>
            <p className="mt-1 text-fg-2">{t(`guide.${s.id}.tour`)}</p>
          </div>
          {s.next > step + 1 && s.next < steps.length && (
            <button type="button" onClick={() => { next.current?.focus(); go(s.next); }} className="mt-2 rounded text-sm font-medium text-accent hover:underline">{t("guide.skip", { section: t(s.title) })}</button>
          )}
        </div>
        <IconButton size="sm" label={t("guide.end")} onClick={() => close()} className="!absolute right-2 top-2.5"><X size={16} /></IconButton>
        <div className="flex items-center gap-2 border-t border-line-soft px-4 py-2.5">
          <span className="mr-auto text-xs tabular-nums text-muted">{t("guide.count", { n: step + 1, total: steps.length })}</span>
          {step > 0 && <Button size="sm" onClick={() => go(step - 1)}>{t("wizard.back")}</Button>}
          <Button ref={next} size="sm" variant="primary" onClick={() => (last ? close() : go(step + 1))}>{last ? t("guide.done") : t("wizard.next")}</Button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ Overview */

function Overview({ close }: { close: (to?: LabelId) => void }) {
  const t = useT();
  const { showGuide, ui } = useEditor();
  const { w, h } = useWindow();
  const rail = ui.navMode !== "top";
  const labels = React.useRef<Partial<Record<LabelId, HTMLButtonElement | null>>>({});
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const [placed, setPlaced] = React.useState<{ boxes: Partial<Record<LabelId, Box>>; at: ReturnType<typeof arrange>["at"]; lines: Line[] } | null>(null);
  const [hot, setHot] = React.useState<LabelId | null>(null);
  /* Coming from another area, the list opens the group of the chosen entry only after the first measuring, and gets wider */
  const [listWidth, setListWidth] = React.useState(0);
  React.useEffect(() => {
    const list = find("structure");
    if (!list) return;
    const watch = new ResizeObserver(() => setListWidth(list.offsetWidth));
    watch.observe(list);
    return () => watch.disconnect();
  }, []);

  React.useLayoutEffect(() => {
    const app = find("app")!;
    app.getAnimations().forEach((a) => a.cancel()); // measured halfway through the zoom, everything would be off
    const ids = LABELS.filter((id) => find(id));
    const heightOf = (id: LabelId, width: number) => { const e = labels.current[id]!; e.style.width = `${width}px`; return e.offsetHeight; };
    const s = shrink(w, h, ids, rail, heightOf);
    app.style.cssText = `transform-origin: 0 0; transform: translate(${s.left}px, ${s.top}px) scale(${s.scale}); height: ${s.height}px`;
    const boxes = Object.fromEntries(ids.map((id) => [id, boxOf(find(id)!)]));
    setPlaced({ boxes, ...arrange(w, s, boxes, rail, heightOf) });
    return () => { app.style.cssText = ""; };
  }, [w, h, rail, listWidth]);
  /* after measuring: only the way to the final place is animated */
  React.useLayoutEffect(() => {
    if (!calm()) find("app")!.animate([{ transform: "translate(0, 0) scale(1)" }, {}], { duration: 220, easing: "cubic-bezier(.22,1,.36,1)" });
  }, []);
  React.useEffect(() => closeRef.current?.focus(), []);

  const onKey = (e: React.KeyboardEvent) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const all = LABELS.map((id) => labels.current[id]).filter((b) => b && b.style.visibility !== "hidden"), i = all.indexOf(document.activeElement as HTMLButtonElement);
    all[i < 0 ? (d > 0 ? 0 : all.length - 1) : (i + d + all.length) % all.length]?.focus();
  };
  const path = (l: Line) => `M${l.points.map((p) => p.map((n) => n.toFixed(1)).join(" ")).join("L")}`;
  return (
    <div onKeyDown={onKey} className="guide-in h-full">
      <DialogPrimitive.Title className="sr-only">{t("guide.title")}</DialogPrimitive.Title>
      {placed && LABELS.map((id) => {
        const b = placed.boxes[id];
        return b && <div key={id} className={`${FRAME} ${hot === id ? "bg-accent/20" : "bg-accent/[0.08]"}`} style={{ left: Math.max(1, b.l - 2), top: b.t - 2, width: b.r - Math.max(1, b.l - 2) + 2, height: b.b - b.t + 4 }} />;
      })}
      <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
        <defs><marker id="guide-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8Z" className="fill-accent" /></marker></defs>
        {placed?.lines.map((l) => (
          <g key={l.id} fill="none">
            <path d={path(l)} className="stroke-surface" strokeWidth={5} />
            <path d={path(l)} className="stroke-accent" strokeWidth={hot === l.id ? 3 : 1.5} markerEnd="url(#guide-arrow)" />
          </g>
        ))}
      </svg>
      {LABELS.map((id) => {
        const p = placed?.at[id];
        return (
          <button key={id} ref={(e) => { labels.current[id] = e; }} type="button" onClick={() => close(id)}
            onMouseEnter={() => setHot(id)} onMouseLeave={() => setHot(null)} onFocus={() => setHot(id)} onBlur={() => setHot(null)}
            style={p ? { left: p.x, top: p.y, width: p.width } : { visibility: "hidden" }}
            className="absolute rounded-lg border border-line bg-surface px-2.5 pb-[7px] pt-1.5 text-left hover:border-accent">
            <span className="block font-semibold text-fg">{t(`guide.${id}.title`)}</span>
            <span className="block text-[0.8125rem] leading-[1.15rem] text-muted">{t(`guide.${id}.short`)}</span>
          </button>
        );
      })}
      <div className="absolute bottom-3.5 right-3.5 flex gap-2">
        <Button size="sm" onClick={() => showGuide({ mode: "tour", step: 0 })}>{t("guide.startTour")}</Button>
        <Button ref={closeRef} size="sm" variant="primary" onClick={() => close()}>{t("dialog.close")}</Button>
      </div>
    </div>
  );
}

/** Narrow windows have no room around the editor: the same labels as a list */
function OverviewList({ close, backTo }: { close: (to?: LabelId) => void; backTo: (e: Event) => void }) {
  const t = useT();
  const { showGuide } = useEditor();
  return (
    <Dialog open onOpenChange={() => close()} onCloseAutoFocus={backTo} title={t("guide.title")} footer={(
      <>
        <Button onClick={() => showGuide({ mode: "tour", step: 0 })}>{t("guide.startTour")}</Button>
        <Button variant="primary" onClick={() => close()}>{t("dialog.close")}</Button>
      </>
    )}>
      <ul className="-mx-2.5">
        {LABELS.filter((id) => find(id) || id === "structure" || id === "form").map((id) => (
          <li key={id}>
            <button type="button" onClick={() => close(id)} className="w-full rounded-md px-2.5 py-2 text-left hover:bg-sunken">
              <span className="block font-semibold text-fg">{t(`guide.${id}.title`)}</span>
              <span className="block text-xs text-muted">{t(`guide.${id}.short`)}</span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
