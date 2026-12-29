/* Widget catalog: which homepage version it is based on, and bringing it up to date from the homepage docs. */
import React from "react";
import { applyCatalogOverlay, CATALOG_BY_TYPE, CATALOG_META, changeId, INFO_WIDGETS } from "@hpe/core";
import type { CatalogChange, CatalogEntry, InfoWidgetEntry } from "@hpe/core";
import { ChevronRight, Info, RefreshCw } from "lucide-react";
import { useAuth } from "./auth";
import { isNewer } from "./homepage-status";
import { ApiError, NetworkError, api, messageOf, notOurs, offline, statusLine, withSession } from "./api";
import { Button, Dialog, Pill, Switch } from "./ui";
import { useEditor, useT } from "./context";

interface Overlay { ref: string | null; date: string; entries: CatalogEntry[]; info?: InfoWidgetEntry[]; changes: CatalogChange[]; noFields: number }
export interface CatalogView { builtIn: string | null; overlay: Overlay | null; latest: { ref: string; checkedAt: string } | null; autoCheck: boolean; updateAvailable: boolean }
interface Preview { ref: string | null; changes: CatalogChange[]; taken: string[]; noFields: number; pages: number; unchanged: number }
interface Progress { done: number; total: number; name: string }

/* One state for the whole app: the forms read the catalog lists directly and only need to know when they changed. */
let view: CatalogView | null = null;
let loadFailed = false;
const listeners = new Set<() => void>();
function setView(v: CatalogView | null) {
  view = v; loadFailed = false;
  applyCatalogOverlay(v?.overlay?.entries ?? [], v?.overlay?.ref ?? null, v?.overlay?.info ?? []);
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
/** Current catalog state from the server; null without a server or before it answered. Re-renders when the catalog changes. */
export const useCatalog = (): CatalogView | null => React.useSyncExternalStore(subscribe, () => view);
/** Loads what an earlier update stored on the server. Without a server the built-in catalog stays. */
export const loadCatalog = () => api<CatalogView>("/api/catalog").then(setView, () => { loadFailed = true; listeners.forEach((f) => f()); });
/** The lists are then those built in, maybe older than what the server has */
export const useCatalogFailed = (): boolean => React.useSyncExternalStore(subscribe, () => loadFailed);

/** Reads the docs on the server; the answer comes line by line, one per page read. */
export async function fetchDocs(onProgress: (p: Progress) => void, signal: AbortSignal): Promise<Preview> {
  const res = await withSession((token) => fetch("/api/catalog/fetch", { method: "POST", credentials: "same-origin", signal, headers: { Accept: "application/x-ndjson", ...token } }));
  if (!res.ok || !res.body) throw new ApiError(res.status, "error", statusLine(res));
  if (!res.headers.get("content-type")?.includes("ndjson")) throw notOurs(res);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read().catch(offline);
    buf += value ?? "";
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const l of lines) {
      if (!l.trim()) continue;
      const m = JSON.parse(l);
      if (m.result) return m.result as Preview;
      if (m.error) throw new ApiError(502, m.error, m.message ?? "", undefined, m);
      onProgress(m as Progress);
    }
    if (done) throw new NetworkError("the answer ended without a result");
  }
}

const short = (ref: string | null | undefined) => (ref ?? "").replace(/^v/, "");
/** Widget types used somewhere in the dashboard; info widgets start with "info:", a type can exist in both sorts */
function usedTypes(cfg: unknown): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) {
      if (k === "widgets" && Array.isArray(x)) x.forEach((w) => { if (typeof w?.type === "string") out.add(w.type); });
      walk(x);
    }
  };
  walk(cfg);
  ((cfg as { infoWidgets?: Array<{ type: string }> }).infoWidgets ?? []).forEach((w) => out.add(`info:${w.type}`));
  return out;
}

function ChangeList({ changes, used }: { changes: CatalogChange[]; used: Set<string> }) {
  const t = useT();
  const group = (kind: CatalogChange["kind"], title: string) => {
    const rows = changes.filter((c) => c.kind === kind);
    if (!rows.length) return null;
    return (
      <section>
        <h3 className="mb-0.5 mt-4 text-xs font-medium text-muted">{title}</h3>
        <ul>
          {rows.map((c) => (
            <li key={`${c.info ? "info:" : ""}${c.t}`} className="flex items-center gap-3 border-t border-line-soft py-2">
              <div className="min-w-0 flex-1">
                <div className="text-fg">{c.n}{c.info && <span className="ml-2 text-xs text-muted">{t("catalog.infoWidget")}</span>}</div>
                <div className="break-words text-xs text-muted">
                  {kind === "new" ? t("catalog.newDetail", { n: c.fields.length })
                    : [c.keys.length && t("catalog.newKeys", { list: c.keys.join(", ") }), c.fields.length && t("catalog.newFields", { list: c.fields.join(", ") }), ...(c.values).map(([key, v]) => t("catalog.newValues", { key, list: v.join(", ") }))].filter(Boolean).join(" · ")}
                </div>
              </div>
              {used.has(c.info ? `info:${c.t}` : c.t) && <Pill tone="accent">{t("catalog.inDashboard")}</Pill>}
            </li>
          ))}
        </ul>
      </section>
    );
  };
  return <>{group("new", t("catalog.new"))}{group("changed", t("catalog.changed"))}</>;
}

/** Everything the docs changed about one widget. */
function ChangeDetail({ c }: { c: CatalogChange }) {
  const t = useT();
  const add = (list: string[]) => list.map((x) => <span key={x} className="mb-1 mr-1 inline-block break-all rounded bg-success/15 px-1.5 font-mono text-fg">+ {x}</span>);
  const row = (key: string, title: string, what: React.ReactNode) => <React.Fragment key={key}><dt className="text-muted">{title}</dt><dd className="min-w-0 text-fg-2">{what}</dd></React.Fragment>;
  return (
    <dl className="grid gap-x-3 gap-y-1 text-[0.8125rem] sm:grid-cols-[9rem_minmax(0,1fr)]">
      {c.keys.length > 0 && row("keys", t("catalog.rowKeys"), add(c.keys))}
      {c.values.map(([key, v]) => row(`v:${key}`, t("catalog.rowValues", { key }), add(v)))}
      {c.fields.length > 0 && row("fields", t("catalog.rowFields"), add(c.fields))}
      {c.gone && row("gone", t("catalog.rowGone"), <><span className="break-words font-mono text-muted">{c.gone.join(", ")}</span><br />{t("catalog.goneHint")}</>)}
    </dl>
  );
}

/** The preview: what to take over is chosen per widget. */
function PickList({ changes, used, taken, sel, onSel }: { changes: CatalogChange[]; used: Set<string>; taken: Set<string>; sel: Set<string>; onSel: (s: Set<string>) => void }) {
  const t = useT();
  const [filter, setFilter] = React.useState<"all" | "used" | "new">("all");
  const [open, setOpen] = React.useState<Set<string>>(new Set());
  const flip = (s: Set<string>, id: string) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; };
  const by = { all: () => true, used: (c: CatalogChange) => used.has(changeId(c)), new: (c: CatalogChange) => c.kind === "new" };
  const shown = changes.filter(by[filter]);
  const ids = shown.map(changeId).filter((id) => !taken.has(id));
  const every = ids.length > 0 && ids.every((id) => sel.has(id));
  const sum = (c: CatalogChange) => c.kind === "new" ? t("catalog.sumNew")
    : [c.keys.length && t("catalog.sumKeys", { n: c.keys.length }), c.values.length && t("catalog.sumValues"), c.fields.length && t("catalog.sumFields", { n: c.fields.length })].filter(Boolean).join(", ");
  return (
    <>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {([["all", "catalog.filterAll"], ["used", "catalog.filterUsed"], ["new", "catalog.new"]] as const).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
            className={`min-h-8 rounded-full border px-3 text-[0.8125rem] ${filter === k ? "border-accent bg-accent/15 text-accent" : "border-line text-fg-2 hover:border-accent"}`}>{t(label)} {changes.filter(by[k]).length}</button>
        ))}
      </div>
      {ids.length > 0 && <button type="button" className="mt-2 min-h-8 text-[0.8125rem] text-accent hover:underline"
        onClick={() => onSel(new Set(every ? [...sel].filter((id) => !ids.includes(id)) : [...sel, ...ids]))}>{t(every ? "catalog.pickNone" : "catalog.pickAll")}</button>}
      <ul className="mt-1">
        {shown.map((c) => {
          const id = changeId(c), isOpen = open.has(id);
          return (
            <li key={id} className="border-t border-line-soft">
              <div className="flex items-center gap-2">
                <label className="grid h-11 w-8 shrink-0 cursor-pointer place-items-center">
                  {!taken.has(id) && <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent-strong))]" checked={sel.has(id)} onChange={() => onSel(flip(sel, id))} aria-label={t("catalog.pick", { name: c.n })} />}
                </label>
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(flip(open, id))} className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 text-left hover:text-accent">
                  <ChevronRight size={14} aria-hidden="true" className={`shrink-0 text-muted transition-transform motion-reduce:transition-none ${isOpen ? "rotate-90" : ""}`} />
                  <span className="min-w-0"><span className="font-medium text-fg">{c.n}</span> <span className="text-xs text-muted">{sum(c)}{c.info && ` · ${t("catalog.infoWidget")}`}</span></span>
                </button>
                {taken.has(id) ? <Pill tone="success">{t("catalog.taken")}</Pill> : used.has(id) && <Pill tone="accent">{t("catalog.inDashboard")}</Pill>}
              </div>
              {isOpen && <div className="pb-3 pl-10"><ChangeDetail c={c} /></div>}
            </li>
          );
        })}
      </ul>
    </>
  );
}

const Note = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-4 flex gap-2.5 rounded-lg border border-line-soft bg-bg px-3 py-2.5 text-fg-2"><Info size={16} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" /><span>{children}</span></p>
);
const Versions = ({ from, to }: { from: string; to?: string }) => (
  <div className="flex flex-wrap items-center gap-2"><Pill>homepage {from}</Pill>{to && <><span aria-hidden="true" className="text-muted">→</span><Pill tone="success">{to}</Pill></>}</div>
);

type Phase = { k: "idle" } | { k: "loading"; p: Progress | null } | { k: "preview"; r: Preview } | { k: "done"; n: number; rest: number } | { k: "error"; e: ApiError | Error };

export function CatalogDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT();
  const { cfg } = useEditor();
  const { homepage: { version: running } } = useAuth();
  const v = useCatalog();
  const [phase, setPhase] = React.useState<Phase>({ k: "idle" });
  const [busy, setBusy] = React.useState(false);
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const abort = React.useRef<AbortController | null>(null);
  const used = React.useMemo(() => usedTypes(cfg), [cfg]);
  React.useEffect(() => { if (!open) { abort.current?.abort(); setPhase({ k: "idle" }); } }, [open]);

  const run = async (fn: () => Promise<CatalogView>, then: Phase = { k: "idle" }) => {
    setBusy(true);
    try { setView(await fn()); setPhase(then); } catch (e) { setPhase({ k: "error", e: e as Error }); } finally { setBusy(false); }
  };
  const call = (path: string, method = "POST", body: unknown = {}) => () => api<CatalogView>(path, { method, body });
  const read = async () => {
    const ac = new AbortController();
    abort.current = ac;
    setPhase({ k: "loading", p: null });
    try { const r = await fetchDocs((p) => setPhase({ k: "loading", p }), ac.signal); setSel(new Set(r.changes.map(changeId).filter((id) => used.has(id) && !r.taken.includes(id)))); setPhase({ k: "preview", r }); }
    catch (e) { if (!ac.signal.aborted) setPhase({ k: "error", e: e as Error }); }
  };
  const cancel = () => { abort.current?.abort(); setPhase({ k: "idle" }); };

  const base = short(v?.builtIn ?? CATALOG_META.ref);
  const current = short(v?.overlay?.ref) || base;
  const date = (iso: string) => new Date(iso).toLocaleDateString();
  const subtitle = v?.overlay ? t("catalog.basedOnDocs", { version: current, date: date(v.overlay.date) }) + (v.overlay.ref ? "" : ` · ${t("catalog.partly", { n: v.overlay.changes.length })}`) : t("catalog.basedOn", { version: base });
  const close = <Button onClick={() => onOpenChange(false)}>{t("dialog.close")}</Button>;
  const readBtn = (label: string, primary = true) => <Button variant={primary ? "primary" : "secondary"} onClick={read}>{label}</Button>;
  const autoCheck = v && (
    <div className="mt-4 border-t border-line-soft pt-4">
      <Switch checked={v.autoCheck} disabled={busy} onCheckedChange={(on) => run(call("/api/catalog", "PUT", { autoCheck: on }), phase)} label={t("catalog.auto")} hint={t("catalog.autoHint")} />
    </div>
  );

  let body: React.ReactNode;
  let footer: React.ReactNode;
  if (!v) {
    body = <p>{t("catalog.noServer")}</p>;
    footer = close;
  } else if (phase.k === "loading") {
    const p = phase.p;
    body = (
      <>
        <Versions from={current} to={v.updateAvailable ? short(v.latest?.ref) : undefined} />
        <div className="mt-4 flex justify-between gap-3 text-xs text-muted" aria-live="polite">
          <span className="truncate">{t("catalog.reading")}{p ? ` ${p.name}` : ""}</span>
          {p && <span className="shrink-0">{t("catalog.progress", { done: p.done, total: p.total })}</span>}
        </div>
        <div role="progressbar" aria-label={t("catalog.reading")} aria-valuemin={0} aria-valuemax={p?.total ?? 100} aria-valuenow={p?.done ?? 0} className="mt-1.5 h-1.5 overflow-hidden rounded-full border border-line-soft bg-bg">
          <div className="h-full bg-accent-strong" style={{ width: `${p ? (p.done / p.total) * 100 : 0}%` }} />
        </div>
      </>
    );
    footer = <Button onClick={cancel}>{t("catalog.cancel")}</Button>;
  } else if (phase.k === "preview") {
    const r = phase.r;
    const open = r.changes.length - r.taken.length;
    body = (
      <>
        <Versions from={base} to={short(r.ref) || undefined} />
        {r.changes.length === 0 ? <p className="mt-3">{t("catalog.nothingNew")}</p> : (
          <>
            <PickList changes={r.changes} used={used} taken={new Set(r.taken)} sel={sel} onSel={setSel} />
            <Note>{t("catalog.newerDocs")}</Note>
          </>
        )}
        {r.noFields > 0 && <Note>{t("catalog.noFields", { n: r.noFields, version: base })}</Note>}
      </>
    );
    footer = (
      <>
        <span className="mr-auto self-center text-xs text-muted">{t("catalog.yamlSafe")}</span>
        <Button onClick={() => setPhase({ k: "idle" })} disabled={busy}>{t("catalog.discard")}</Button>
        <Button variant="primary" disabled={busy || (open > 0 && !sel.size)} onClick={() => run(call("/api/catalog/apply", "POST", { ids: [...sel] }), { k: "done", n: sel.size, rest: open - sel.size })}>
          {!open ? t("catalog.apply") : sel.size ? t("catalog.applyN", { n: sel.size }) : t("catalog.applyNone")}</Button>
      </>
    );
  } else if (phase.k === "error") {
    const e = phase.e;
    const code = e instanceof ApiError ? e.code : "";
    const data = e instanceof ApiError ? e.data : null;
    const docs = ["unreachable", "layout", "incomplete"].find((k) => code === `catalog-${k}`); // anything else has nothing to do with the docs
    body = (
      <>
        <p role="alert" className="rounded-lg border border-danger/50 px-3 py-2.5 font-medium text-fg">{docs ? t(`catalog.err.${docs}`) : messageOf(e, t)}</p>
        <p className="mt-3">{code === "catalog-incomplete" && data?.total ? t("catalog.err.pages", { failed: data.failed, total: data.total }) : ""} {t("catalog.err.kept")}</p>
        {docs && docs !== "layout" && <p className="mt-2 text-muted">{t("catalog.err.hint")}</p>}
      </>
    );
    footer = <>{close}<Button variant="primary" onClick={() => setPhase({ k: "idle" })}>{t("catalog.back")}</Button></>;
  } else if (phase.k === "done" && v.overlay) {
    body = (
      <>
        <div role="status" className="flex items-center gap-3 rounded-lg border border-success/50 bg-success/10 px-3 py-2.5">
          <span className="flex-1 font-medium text-fg">{phase.rest > 0 ? t("catalog.donePart", { n: phase.n }) : v.overlay.changes.length ? t("catalog.done", { version: current }) : t("catalog.doneSame", { version: current })}</span>
          <Button size="sm" disabled={busy} onClick={() => run(call("/api/catalog/undo", "POST", { applied: v.overlay!.date }))}>{t("catalog.undo")}</Button>
        </div>
        <ChangeList changes={v.overlay.changes} used={used} />
        {autoCheck}
      </>
    );
    footer = close;
  } else {
    const checked = v.latest ? t("catalog.checkedAt", { date: new Date(v.latest.checkedAt).toLocaleString() }) : t("catalog.notChecked");
    body = (
      <>
        <Versions from={current} to={v.updateAvailable ? short(v.latest?.ref) : undefined} />
        {/* a homepage newer than the catalogue shows that the last check is out of date */}
        {(v.updateAvailable || !isNewer(running, current)) && <p className="mt-3">{v.updateAvailable ? t("catalog.available", { version: short(v.latest?.ref) }) : v.latest ? t("catalog.upToDate", { version: current }) : t("catalog.unknown")}</p>}
        <p className="mt-1 text-xs text-muted">{checked}</p>
        {running && <p className="mt-3">{t("catalog.running", { version: short(running) })} {isNewer(current, running) ? t("catalog.newer") : isNewer(running, current) ? t("catalog.older") : isNewer(v.latest?.ref ?? "", running) ? t("catalog.runningOld", { version: short(v.latest?.ref) }) : ""}</p>}
        {v.overlay && v.overlay.changes.length > 0 && <ChangeList changes={v.overlay.changes} used={used} />}
        <Note>{t("catalog.readNote")}</Note>
        {autoCheck}
      </>
    );
    footer = (
      <>
        {v.overlay && <Button disabled={busy} onClick={() => run(call("/api/catalog", "DELETE"))} className="mr-auto">{t("catalog.reset", { version: base })}</Button>}
        {v.updateAvailable
          ? <>{close}{readBtn(t("catalog.read"))}</>
          : <><Button disabled={busy} onClick={() => run(call("/api/catalog/check"))}>{t("catalog.check")}</Button>{readBtn(t("catalog.read"), false)}{close}</>}
      </>
    );
  }
  return <Dialog open={open} onOpenChange={onOpenChange} title={t("catalog.title")} description={subtitle} footer={footer}>{body}</Dialog>;
}

/** Options an update from the docs added to a widget that was known before. */
export const freshOptions = (type: string, info = false): string[] =>
  view?.overlay?.changes.find((c) => c.kind === "changed" && c.t === type && !!c.info === info)?.keys ?? [];

type OnePhase = "loading" | "same" | "undone" | { done: string } | { change: CatalogChange } | { error: string };
/** In the form of a widget: reads its docs page and shows what is new before anything is taken over. Give it the type as key. */
export function DocCompare({ type, info = false }: { type: string; info?: boolean }) {
  const t = useT();
  const v = useCatalog();
  const [phase, setPhase] = React.useState<OnePhase | null>(null);
  const [busy, setBusy] = React.useState(false);
  if (!v || !(info ? INFO_WIDGETS.some((w) => w.type === type) : CATALOG_BY_TYPE[type] && !CATALOG_BY_TYPE[type].d)) return null;
  const failed = (e: unknown) => {
    const docs = ["unreachable", "layout", "unknown"].find((k) => e instanceof ApiError && e.code === `catalog-${k}`);
    setPhase({ error: `${docs ? t(`catalog.err.${docs}`) : messageOf(e, t)} ${t("catalog.err.kept")}` });
  };
  const read = async () => {
    setPhase("loading");
    try {
      const r = await api<Pick<Preview, "changes" | "taken">>("/api/catalog/fetch-one", { method: "POST", body: { type, info } });
      const change = r.changes.find((c) => !r.taken.includes(changeId(c)));
      setPhase(change ? { change } : "same");
    } catch (e) { failed(e); }
  };
  const save = async (path: string, body: unknown, then: (r: CatalogView) => OnePhase) => {
    setBusy(true);
    try { const r = await api<CatalogView>(path, { method: "POST", body }); setView(r); setPhase(then(r)); } catch (e) { failed(e); } finally { setBusy(false); }
  };
  const box = "mb-3 rounded-lg border px-3 py-2.5 text-[0.8125rem] text-fg-2";
  return (
    <>
      <button type="button" onClick={read} disabled={busy || phase === "loading"} className="mb-3 ml-4 inline-flex items-center gap-1 text-[0.8125rem] text-accent hover:underline disabled:opacity-60">
        <RefreshCw size={11} aria-hidden="true" /> {t("catalog.compare")}</button>
      <div role="status">
        {phase === "loading" && <p className={`${box} border-line-soft`}>{t("catalog.reading")}</p>}
        {phase === "same" && <p className={`${box} border-line-soft`}>{t("catalog.nothingNew")}</p>}
        {phase === "undone" && <p className={`${box} border-line-soft`}>{t("catalog.undone")}</p>}
        {phase && typeof phase === "object" && "done" in phase && <p className={`${box} flex items-center gap-3 border-success/50 bg-success/10`}><span className="flex-1">{t("catalog.oneDone")}</span>
          {v.overlay?.date === phase.done && <Button size="sm" disabled={busy} onClick={() => save("/api/catalog/undo", { applied: phase.done }, () => "undone")}>{t("catalog.undo")}</Button>}</p>}
        {phase && typeof phase === "object" && "error" in phase && <p className={`${box} border-danger/50`}>{phase.error}</p>}
        {phase && typeof phase === "object" && "change" in phase && (
          <div className={`${box} border-accent/50`}>
            <p className="mb-2 font-medium text-fg">{t("catalog.oneNew", { name: phase.change.n })}</p>
            <ChangeDetail c={phase.change} />
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="primary" disabled={busy} onClick={() => save("/api/catalog/apply", { ids: [changeId(phase.change)], one: true }, (r) => ({ done: r.overlay?.date ?? "" }))}>{t("catalog.oneApply")}</Button>
              <Button size="sm" disabled={busy} onClick={() => setPhase(null)}>{t("catalog.discard")}</Button>
            </div>
            <p className="mt-2 text-muted">{t("catalog.oneHint")} {t("catalog.newerDocs")}</p>
          </div>
        )}
      </div>
    </>
  );
}
