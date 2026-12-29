// Connection to the server: load live files, save the draft, publish.
import { createContext, useCallback, useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AlertTriangle, CloudUpload, Check, Loader2, RotateCw } from "lucide-react";
import { applyImportBatch, applyImportFile, buildAll, comparableText, diffLines, emptyConfig, entryIds, isEmptyYaml, isYamlName, fileError, patchIds, queue, summarizeDiff, workingText } from "@hpe/core";
import type { Config } from "@hpe/core";
import { ApiError, deleteDraft, getDraft, getLiveFiles, messageOf, publishFiles, putDraft } from "./api";
import type { LiveFile, PublishBody, PublishResult } from "./api";
import { cx, Button, Dialog, useConfirm } from "./ui";
import { signedOut } from "./auth";
import { useT } from "./context";
import { useOpenCheck, useWarnCount } from "./findings";
import type { TFunc, useEditorConfig } from "./context";

/** A file that would be written on the next publish */
interface PendingFile { name: string; isNew: boolean; add: number; del: number; edited?: boolean }

const hashesOf = (files: LiveFile[]) => Object.fromEntries(files.map((f) => [f.name, f.hash]));

/** Which files would change if published now? What the editor
    generated when reading in (snap) is compared with what it generates now, i.e. exactly the user's change. */
export function pendingOf(cfg: Config, files: Record<string, string>): PendingFile[] {
  const out: PendingFile[] = [];
  for (const name of Object.keys(files)) {
    const gen = files[name];
    const known = (cfg.raw || {})[name] !== undefined;
    if (cfg.edited?.[name] !== undefined) { // edited as text: comments count too
      const text = workingText(cfg, name, gen); const live = cfg.raw[name];
      if (text !== live) { const sum = summarizeDiff(diffLines(live ?? "", text)); out.push({ name, isNew: !known, add: sum.added, del: sum.removed, edited: true }); }
      continue;
    }
    if (known) {
      const snap = (cfg.snap || {})[name];
      if (gen === snap) continue;
      const sum = summarizeDiff(diffLines(comparableText(name, snap ?? ""), comparableText(name, gen)));
      if (sum.changed) out.push({ name, isNew: false, add: sum.added, del: sum.removed });
    } else {
      const empty = isYamlName(name) ? isEmptyYaml(gen) : !gen.trim();
      if (!empty) out.push({ name, isNew: true, add: gen.split("\n").length, del: 0 });
    }
  }
  return out;
}

/** What the editor wants to write: a state and the files it makes */
interface Wanted { cfg: Config; files: Record<string, string>; list: PendingFile[] }
const wantedOf = (cfg: Config): Wanted => { const files = buildAll(cfg) as Record<string, string>; return { cfg, files, list: pendingOf(cfg, files) }; };

/** The live files now hold `texts`, written from the state `was`: new basis for further changes. What was changed after `was` stays pending. */
export function markWritten(now: Config, was: Pick<Wanted, "cfg" | "files">, texts: Record<string, string | undefined>): Config {
  const raw = { ...now.raw }; const snap = { ...now.snap }; const snapIds = { ...now.snapIds }; const edited = { ...now.edited }; const ids = entryIds(was.cfg);
  for (const [n, text] of Object.entries(texts)) {
    if (now.edited?.[n] === was.cfg.edited?.[n]) { snap[n] = was.files[n]; snapIds[n] = ids[n]; delete edited[n]; }
    else { // edited as text since then: snap belongs to that text and stays
      const mine = now.edited?.[n] ?? now.raw[n];
      if (mine === text || mine === undefined) delete edited[n]; else edited[n] = mine;
    }
    if (text !== undefined) raw[n] = text;
  }
  return { ...now, raw, snap, snapIds, edited };
}

/** A draft of an older version does not know kubernetes.yaml and proxmox.yaml: read them from the live files, or a form filled in later
    would replace what they contain. Files the draft already has values for are left to the conflict check. */
export function adoptNewFiles(cfg: Config, hashes: Record<string, string | null>, live: Array<Pick<LiveFile, "name" | "text" | "hash">>, t: TFunc) {
  const built = buildAll(cfg);
  for (const n of ["kubernetes.yaml", "proxmox.yaml"] as const) {
    const f = live.find((x) => x.name === n);
    if (!f || cfg.raw?.[n] !== undefined || !isEmptyYaml(built[n])) continue;
    cfg = applyImportFile(cfg, n, f.text, t, n).cfg;
    hashes = { ...hashes, [n]: f.hash };
  }
  return { cfg, hashes };
}

/** Whether the files are back as they were after writing them failed; '' for any other error */
export function rollbackText(e: unknown, t: TFunc): string {
  if (!(e instanceof ApiError && e.code === "publish-failed")) return "";
  return t(e.data?.rolledBack ? "publish.rolledBack" : "publish.notRolledBack");
}

export type SyncState = ReturnType<typeof useServerSync>;
const Ctx = createContext<SyncState | null>(null);
export const useSync = () => useContext(Ctx);

/** State of the server connection. Without a server (enabled=false) the hook does nothing. */
export function useServerSync({ enabled, config, files, t, session }: { enabled: boolean; config: ReturnType<typeof useEditorConfig>; files: Record<string, string>; t: TFunc; /** counts up when someone signs in again */ session: number }) {
  const { cfgRef } = config;
  const [phase, setPhase] = useState<"off" | "loading" | "ready" | "error">(enabled ? "loading" : "off");
  const [error, setError] = useState("");
  const [importErrors, setImportErrors] = useState<Array<{ name: string; raw: string; text: string }>>([]);
  const [olderFiles, setOlderFiles] = useState<string[]>([]);
  const [draftState, setDraftState] = useState<"clean" | "saving" | "saved" | "error">("clean");
  const [draftError, setDraftError] = useState("");
  const [hasDraft, setHasDraft] = useState(false);
  const [clash, setClash] = useState(false);
  const [clashError, setClashError] = useState("");
  const draftStamp = useRef<string | null>(null);
  const baseHashes = useRef<Record<string, string | null>>({});
  /* The state the server has (live files or draft). State, not a ref: the quick save compares again once a save is through */
  const [saved, setSaved] = useState<Config | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef({ hasDraft: false, unsaved: false, ready: false });

  /* Only for display, so it may lag behind while typing in large files. Saving and publishing work it out anew */
  const shown = useDeferredValue(useMemo(() => ({ cfg: config.cfg, files }), [config.cfg, files]));
  const pending = useMemo(() => (enabled && phase === "ready" ? pendingOf(shown.cfg, shown.files) : []), [enabled, phase, shown]);
  latest.current = { hasDraft, unsaved: draftState === "saving" || draftState === "error", ready: phase === "ready" };

  const load = useCallback(async (useDraft = true) => {
    setPhase("loading"); setError(""); setOlderFiles([]); setClash(false); setClashError("");
    try {
      const [live, draft] = await Promise.all([getLiveFiles(), getDraft()]);
      const hashes = hashesOf(live);
      draftStamp.current = draft?.savedAt ?? null;
      const imp = applyImportBatch(emptyConfig(), live.map((f) => ({ name: f.name, text: f.text })), t);
      setImportErrors(live.flatMap((f) => { const text = isYamlName(f.name) && fileError(f.name, f.text, t); return text ? [{ name: f.name, raw: f.text, text }] : []; }));
      let next = imp.cfg;
      if (draft && useDraft) {
        const known = adoptNewFiles({ ...emptyConfig(), ...draft.cfg }, draft.baseHashes || {}, live, t);
        next = known.cfg; baseHashes.current = known.hashes;
        const names = new Set([...Object.keys(hashes), ...Object.keys(baseHashes.current)]);
        setOlderFiles([...names].filter((n) => (baseHashes.current[n] ?? null) !== (hashes[n] ?? null)));
      } else {
        baseHashes.current = hashes;
      }
      config.load(next);
      setSaved(config.cfgRef.current);
      setHasDraft(!!draft && useDraft);
      setDraftState(draft && useDraft ? "saved" : "clean");
      setPhase("ready");
    } catch (e) {
      setError(t("sync.loadError", { reason: messageOf(e, t) })); setPhase("error");
    }
  }, [config, t]);

  useEffect(() => { if (enabled) load(true); }, [enabled]);

  /* The last publish whose outcome is unknown: the answer got lost, the files may be written all the same */
  const unsure = useRef<Wanted | null>(null);

  /* Saves and publishing run one after another: a second save (timer plus "save now") sees the stamp the first one
     returned, and a save cannot land on the server after the publish that removed the draft */
  const inOrder = useMemo(queue, []);
  const refused = useRef(false); // the server answered and said no, for example because the session is over: trying again changes nothing
  /** false = not on the server, null = not either, because the session is over: the sign-in page says so, and it is saved after signing in */
  const saveDraft = useCallback(() => inOrder(async () => {
    if (!latest.current.ready) return true; // the files are not loaded: the editor holds the example or a discarded state
    clearTimeout(timer.current);
    const had = latest.current.hasDraft; const { cfg, list: p } = wantedOf(cfgRef.current);
    setDraftState("saving");
    const save = async () => {
      if (!p.length) { if (had) { await deleteDraft(draftStamp.current); draftStamp.current = null; setHasDraft(false); } setDraftState("clean"); }
      else { draftStamp.current = (await putDraft(cfg, baseHashes.current, draftStamp.current)).savedAt; setHasDraft(true); setDraftState("saved"); }
      setSaved(cfg);
    };
    try {
      await save().catch(async (e) => {
        /* the publish whose answer got lost removed the draft. Without one it was another window, which may even have changed the folder */
        if (!(e instanceof ApiError && e.code === "draft-conflict") || !unsure.current || (await getDraft())) throw e;
        draftStamp.current = null;
        await save();
      });
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.code === "draft-conflict") setClash(true);
      refused.current = e instanceof ApiError && e.status < 500;
      setDraftError(messageOf(e, t));
      setDraftState("error");
      return signedOut(e) ? null : false;
    }
  }), [inOrder, cfgRef, t]);

  /* Not yet on the server: ask before the page is left, and save when the editor is closed inside the app (connection settings) */
  const unsaved = draftState === "saving" || draftState === "error" || (clash && config.cfg !== saved);
  useEffect(() => {
    if (!enabled || !unsaved) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [enabled, unsaved]);
  useEffect(() => () => { if (latest.current.unsaved) void saveDraft(); }, [saveDraft]);

  /* Signed in again after the session had expired: make up for what failed in between */
  useEffect(() => { if (!session) return; if (phase === "error") void load(true); else if (draftState === "error") void saveDraft(); }, [session]);

  /* The server was away, for example restarted: try again without waiting for the next edit */
  useEffect(() => {
    if (draftState !== "error" || refused.current || clash || phase !== "ready") return;
    const again = setTimeout(saveDraft, 10_000);
    return () => clearTimeout(again);
  }, [draftState, clash, phase, saveDraft]);

  /* Another window changed the draft: take over its current stamp and overwrite it with this window's state */
  const keepMine = useCallback(async () => {
    setClashError("");
    try { draftStamp.current = (await getDraft())?.savedAt ?? null; setClash(false); await saveDraft(); }
    catch (e) { setClashError(messageOf(e, t)); } // the banner stays
  }, [saveDraft, t]);

  /* Quick save: shortly after the last change, without anyone having to think of it */
  useEffect(() => {
    if (!enabled || phase !== "ready" || clash) return;
    /* undone before the save went out: nothing to do. After it the state differs from the saved one and is saved again */
    if (config.cfg === saved) { setDraftState(latest.current.hasDraft ? "saved" : "clean"); return; }
    setDraftState("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(saveDraft, 1200);
    return () => clearTimeout(timer.current);
  }, [enabled, phase, clash, config.cfg, saved, saveDraft]);

  const reload = useCallback(() => inOrder(async () => {
    clearTimeout(timer.current); // after the save in flight, which would bring the draft back
    /* a draft that stays would come back the next time the page opens */
    try { await deleteDraft(); }
    catch (e) { setError(t("sync.discardError", { reason: messageOf(e, t) })); setPhase("error"); return; }
    await load(false);
  }), [inOrder, load, t]);

  /* ---- Publish ---- */
  const [pub, setPub] = useState<{ open: boolean; busy: boolean; result: PublishResult | null; conflict: string[] | null; error: string }>({ open: false, busy: false, result: null, conflict: null, error: "" });
  const openPublish = () => setPub({ open: true, busy: false, result: null, conflict: null, error: "" });
  const closePublish = () => setPub((p) => ({ ...p, open: false }));

  const publish = useCallback((force = false) => inOrder(async () => {
    clearTimeout(timer.current);
    setPub((p) => ({ ...p, busy: true, error: "", conflict: null }));
    const settled: PublishResult["written"] = [];
    /* Files that already hold exactly what `was` wanted to write were written by it, not by someone else */
    const settle = async (was: Wanted) => {
      const texts: Record<string, string> = {};
      for (const f of await getLiveFiles()) {
        if (!was.list.some((p) => p.name === f.name) || f.hash === baseHashes.current[f.name] || f.text !== workingText(was.cfg, f.name, was.files[f.name])) continue;
        texts[f.name] = f.text; baseHashes.current[f.name] = f.hash;
        settled.push({ name: f.name, hash: f.hash, text: f.text, preserved: true });
      }
      if (!Object.keys(texts).length) return false;
      config.load(markWritten(cfgRef.current, was, texts));
      if (!(await getDraft())) { draftStamp.current = null; setHasDraft(false); }
      return true;
    };
    const send = async (w: Wanted, over: boolean) => {
      const body: PublishBody = { files: {}, baseHashes: {}, force: over, draft: draftStamp.current };
      for (const { name } of w.list) {
        const known = w.cfg.raw?.[name] !== undefined && w.cfg.snap?.[name] !== undefined;
        body.files[name] = { gen: w.files[name], ...(known ? { base: w.cfg.snap[name], ids: patchIds(w.cfg, name) } : {}),
          ...(w.cfg.edited?.[name] !== undefined ? { text: workingText(w.cfg, name, w.files[name]) } : {}) };
        body.baseHashes[name] = baseHashes.current[name] ?? null;
      }
      const r = await publishFiles(body).catch((e) => { if (!(e instanceof ApiError) || e.status >= 500) unsure.current = w; throw e; });
      for (const w2 of r.written) baseHashes.current[w2.name] = w2.hash;
      if (r.written.length && !r.draftKept) draftStamp.current = null; // the server removed the draft
      /* Undo must not reach back behind the publish: those states carry the old comparison state and would show as live */
      config.load(markWritten(cfgRef.current, w, Object.fromEntries([...r.written.map((f) => [f.name, f.text]), ...r.unchanged.map((n) => [n, body.files[n].text ?? cfgRef.current.raw[n]])])));
      return r;
    };
    try {
      if (unsure.current) await settle(unsure.current);
      let r: PublishResult = { written: [], unchanged: [], backup: null, removedBackups: [] };
      const first = wantedOf(cfgRef.current);
      if (first.list.length) {
        try { r = await send(first, force); }
        catch (e) {
          const conflict = e instanceof ApiError && e.code === "conflict";
          if (!(conflict || (unsure.current && !(e instanceof ApiError && e.code === "publish-failed"))) || !(await settle(first).catch(() => false))) throw e;
          const rest = wantedOf(cfgRef.current);
          if (rest.list.length) { if (!conflict) throw e; r = await send(rest, false); }
        }
      }
      unsure.current = null;
      r = { ...r, written: [...settled.filter((f) => !r.written.some((w) => w.name === f.name)), ...r.written] };
      /* Overwritten live files keep entries of others that this editor does not know: read everything anew */
      if (force) await load(false);
      else { setSaved(wantedOf(cfgRef.current).list.length ? null : cfgRef.current); setHasDraft(false); setDraftState("clean"); setOlderFiles([]); }
      if (r.draftKept) { draftStamp.current = "another"; setHasDraft(true); setClash(true); } // a stamp the server refuses: only keepMine may touch that draft
      setPub((p) => ({ ...p, busy: false, result: r }));
    } catch (e) {
      if (latest.current.unsaved) { clearTimeout(timer.current); timer.current = setTimeout(saveDraft, 1200); } // publishing had stopped the quick save
      if (e instanceof ApiError && e.code === "conflict") setPub((p) => ({ ...p, busy: false, conflict: e.data?.files || [] }));
      else if (e instanceof ApiError && e.code === "publish-failed") {
        setPub((p) => ({ ...p, busy: false, error: t("publish.failed", { file: e.data?.file || "?", reason: e.message }) + " " + rollbackText(e, t) }));
      } else setPub((p) => ({ ...p, busy: false, error: t("publish.error", { reason: e instanceof ApiError && e.data?.problem ? `${e.data.file}: ${t(`problem.${e.data.problem.code}`, e.data.problem.params)}` : messageOf(e, t) }) }));
    }
  }), [config, cfgRef, t, inOrder, load, saveDraft]);

  /* Files that cannot be read and would be replaced as a whole. The server refuses them as well */
  const unreadable = useMemo(() => (pub.open ? pending.filter((p) => !p.edited && !p.isNew && isYamlName(p.name) && fileError(p.name, shown.cfg.raw[p.name], t)).map((p) => p.name) : []), [pub.open, pending, shown, t]);

  return {
    unreadable, enabled, phase, error, olderFiles,
    /* gone as soon as the file was repaired as text or published */
    importErrors: importErrors.filter((e) => config.cfg.edited?.[e.name] === undefined && config.cfg.raw?.[e.name] === e.raw).map((e) => e.text), dismissOlder: () => setOlderFiles([]),
    draftState, draftError, unsaved, pending, saveDraft, reload, retry: () => load(true), clash, clashError, keepMine, loadTheirs: () => load(true),
    pub, openPublish, closePublish, publish,
  };
}

export function SyncProvider({ value, children }: { value: SyncState; children: ReactNode }) { return <Ctx.Provider value={value}>{children}</Ctx.Provider>; }

/** Runs what closes the editor (connection settings, signing out) once the draft is saved. If that fails, only when the user agrees to lose the edits. */
export function useLeave() {
  const s = useSync();
  const t = useT();
  const ask = useConfirm();
  return async (go: () => void) => {
    const ok = !s?.unsaved || (await s.saveDraft());
    if (ok === null || (!ok && !(await ask({ title: t("sync.saveError"), message: t("sync.leaveText"), confirmLabel: t("sync.leave"), cancelLabel: t("confirm.cancel") })))) return;
    go();
  };
}

/* ---------------------- Display ---------------------- */

/** State in the header plus the button for publishing */
export function SyncControls() {
  const s = useSync();
  const t = useT();
  if (!s || !s.enabled) return null;
  const n = s.pending.length;
  const label = s.draftState === "saving" ? t("sync.saving") : s.draftState === "error" ? t("sync.saveError")
    : n ? (s.draftState === "saved" ? t("sync.saved") : t("sync.saving")) : t("sync.live");
  const hint = s.draftState === "error" ? t("sync.saveErrorWhy", { reason: s.draftError }) : t("sync.saveNow");
  const Icon = s.draftState === "saving" ? Loader2 : s.draftState === "error" ? AlertTriangle : Check;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <button type="button" onClick={s.saveDraft} title={s.draftState === "error" ? hint : `${label}. ${hint}`}
        className={`flex min-h-6 min-w-0 items-center gap-1.5 whitespace-nowrap text-xs ${s.draftState === "error" ? "text-danger" : "text-muted hover:text-fg"}`}>
        <Icon size={13} className={`shrink-0 ${s.draftState === "saving" ? "animate-spin" : ""}`} aria-hidden="true" />
        <span role="status" className={cx("truncate max-[999px]:sr-only", s.draftState !== "error" && "draft-ok")}>{label}</span>
      </button>
      <Button data-guide="publish" size="sm" variant="primary" className="shrink-0" disabled={!n} onClick={s.openPublish}>
        <CloudUpload size={15} aria-hidden="true" />
        <span className="max-[899px]:sr-only">{t("publish.button")}{n ? ` (${t("sync.pending", { count: n })})` : ""}</span>
        {n ? <span className="min-[900px]:hidden" aria-hidden="true">{n}</span> : null}
      </Button>
    </div>
  );
}

/** What the check calls probably wrong, before it goes live. It does not block: the check can be mistaken */
function PublishWarnings() {
  const count = useWarnCount();
  const openCheck = useOpenCheck();
  const s = useSync();
  const t = useT();
  if (!count) return null;
  return (
    <p className="mt-3 flex items-center gap-2 rounded-md border border-warn/50 px-3 py-2 text-sm text-fg">
      <AlertTriangle size={15} className="shrink-0 text-warn" aria-hidden="true" />
      <span className="flex-1">{t("check.count", { count })}</span>
      <Button size="sm" disabled={s?.pub.busy} onClick={() => { s?.closePublish(); openCheck(); }}>{t("check.show")}</Button>
    </p>
  );
}

export function PublishDialog() {
  const s = useSync();
  const t = useT();
  if (!s || !s.enabled) return null;
  const { pub } = s;
  const result = pub.result;
  const done = !!result;
  const names = (list: string[]) => list.join(", ");
  const edited = (pub.conflict ?? []).filter((n) => s.pending.some((p) => p.name === n && p.edited));

  const footer = done ? (
    <Button variant="primary" onClick={s.closePublish}>{t("publish.close")}</Button>
  ) : pub.conflict ? (
    <>
      <Button onClick={s.closePublish}>{t("publish.cancel")}</Button>
      <Button variant="danger" onClick={() => s.publish(true)} disabled={pub.busy}>{t("publish.conflictOverwrite")}</Button>
      <Button variant="primary" onClick={async () => { s.closePublish(); await s.reload(); }} disabled={pub.busy}>
        <RotateCw size={14} aria-hidden="true" /> {t("publish.conflictReload")}
      </Button>
    </>
  ) : (
    <>
      <Button onClick={s.closePublish} disabled={pub.busy}>{t("publish.cancel")}</Button>
      <Button variant="primary" onClick={() => s.publish(false)} disabled={pub.busy || !s.pending.length || s.unreadable.length > 0} autoFocus>
        {pub.busy ? t("publish.working") : t("publish.confirm")}
      </Button>
    </>
  );

  return (
    <Dialog open={pub.open} onOpenChange={(o) => { if (!o && !pub.busy) s.closePublish(); }} title={pub.conflict ? t("publish.conflictTitle") : t("publish.title")}
      description={done || pub.conflict ? undefined : t("publish.intro")} size="md" footer={footer}>
      {result ? (
        <div className="space-y-2 text-sm">
          <p className="flex items-center gap-2 text-success"><Check size={16} aria-hidden="true" />
            {result.written.length ? t("publish.done", { count: result.written.length, backup: result.backup || "–" }) : t("publish.nothing")}</p>
          {result.written.filter((w) => !w.preserved && /\.ya?ml$/.test(w.name)).map((w) => (
            <p key={w.name} className="text-warn">{t("publish.notPreserved", { file: w.name })}</p>
          ))}
        </div>
      ) : pub.conflict ? (
        <div className="space-y-2 text-sm text-fg-2">
          <p>{t("publish.conflictText", { files: names(pub.conflict) })}</p>
          {edited.length > 0 && <p>{t("publish.conflictEdited", { files: names(edited) })}</p>}
        </div>
      ) : (
        <>
          <ul className="divide-y divide-line-soft rounded-md border border-line-soft text-sm">
            {s.pending.map((p) => (
              <li key={p.name} className="flex items-center gap-3 px-3 py-2">
                <span className="font-mono text-fg">{p.name}</span>
                {p.isNew && <span className="rounded bg-accent/15 px-1.5 py-0.5 text-xs text-accent">{t("publish.new")}</span>}
                <span className="ml-auto font-mono text-xs text-muted">{t("publish.lines", { add: p.add, del: p.del })}</span>
              </li>
            ))}
          </ul>
          <PublishWarnings />
          {s.unreadable.length > 0 && <p role="alert" className="mt-3 rounded-md border border-danger/50 px-3 py-2 text-sm text-danger">{t("publish.unreadable", { files: names(s.unreadable) })}</p>}
          {pub.error && <p role="alert" className="mt-3 rounded-md border border-danger/50 px-3 py-2 text-sm text-danger">{pub.error}</p>}
        </>
      )}
    </Dialog>
  );
}

/** Notice bar below the header: draft older than live, read errors during import */
export function SyncBanners() {
  const s = useSync();
  const t = useT();
  if (!s || !s.enabled) return null;
  return (
    <>
      {s.clash && (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-warn/40 bg-warn/10 px-4 py-2 text-sm">
          <AlertTriangle size={15} className="text-warn" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <strong className="mr-2">{t("sync.clashTitle")}</strong>
            <span className="text-fg-2">{t(s.pending.length ? "sync.clashText" : "sync.clashPublished")}</span>
            {s.clashError && <p className="text-danger">{t("sync.clashError", { reason: s.clashError })}</p>}
          </div>
          <Button size="sm" onClick={s.loadTheirs}>{t("sync.clashLoad")}</Button>
          <Button size="sm" variant="danger" onClick={s.keepMine}>{t("sync.clashKeep")}</Button>
        </div>
      )}
      {s.olderFiles.length > 0 && (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-warn/40 bg-warn/10 px-4 py-2 text-sm">
          <AlertTriangle size={15} className="text-warn" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <strong className="mr-2">{t("sync.draftOlderTitle")}</strong>
            <span className="text-fg-2">{t("sync.draftOlderText", { files: s.olderFiles.join(", ") })}</span>
          </div>
          <Button size="sm" onClick={s.dismissOlder}>{t("sync.draftKeep")}</Button>
          <Button size="sm" variant="danger" onClick={s.reload}>{t("sync.draftDiscard")}</Button>
        </div>
      )}
      {s.importErrors.length > 0 && (
        <div role="alert" className="border-b border-danger/40 bg-danger/10 px-4 py-2 text-sm text-fg">
          {s.importErrors.map((m, i) => <p key={i}>{m}</p>)}
        </div>
      )}
    </>
  );
}

/** Full-screen notice while the files are loading or loading failed */
export function SyncGate({ children }: { children: ReactNode }) {
  const s = useSync();
  const t = useT();
  if (!s || !s.enabled || s.phase === "ready") return <>{children}</>;
  return (
    <main className="flex min-h-full flex-1 items-center justify-center bg-bg p-6 text-fg">
      {s.phase === "error" ? (
        <div className="max-w-md space-y-3 text-center">
          <p role="alert" className="text-danger">{s.error}</p>
          <Button variant="primary" onClick={s.retry}>{t("sync.retry")}</Button>
        </div>
      ) : (
        <p className="flex items-center gap-2 text-muted" aria-busy="true"><Loader2 size={16} className="animate-spin" aria-hidden="true" />{t("sync.loading")}</p>
      )}
    </main>
  );
}
