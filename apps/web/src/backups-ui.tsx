// Backups (list, details, comparison, restore) and account dialog.
import { useCallback, useEffect, useRef, useState } from "react";
import type { SyntheticEvent } from "react";
import { History, Trash2, RotateCcw, Plus } from "lucide-react";
import { collapseDiff, comparableText, diffLines, summarizeDiff } from "@hpe/core";
import {
  changeAccount, createBackup, deleteBackup, getLiveFiles, listBackups, messageOf, readBackup, restoreBackup, saveSettings,
} from "./api";
import type { BackupMeta } from "./api";
import { errorText, useAuth } from "./auth";
import { useEditor, useT } from "./context";
import { rollbackText } from "./sync";
import type { TFunc } from "./context";
import { PanelsToggle } from "./nav";
import { Button, Dialog, Field, Pill, TextInput, useConfirm } from "./ui";

const when = (iso: string) => { try { return new Date(iso).toLocaleString(); } catch { return iso; } };
const kb = (n: number) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);
/** Name of the config folder a set comes from, if it is not the connected one */
const elsewhere = (m: BackupMeta, place?: string) => (m.place && place && m.place !== place ? (JSON.parse(m.place) as Array<string | number>).join(":") : "");
const tone: Record<BackupMeta["kind"], "neutral" | "accent" | "warn"> = { auto: "neutral", manual: "accent", restore: "warn" };

/* ---------------------------------------------------------------- State */

export function useBackups({ enabled, t, reloadLive }: { enabled: boolean; t: TFunc; reloadLive: () => Promise<void> }) {
  const [list, setList] = useState<BackupMeta[]>([]);
  const [keep, setKeepState] = useState(5);
  const [place, setPlace] = useState<string>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [cmp, setCmp] = useState<{ id: string; backup: Record<string, string>; live: Record<string, string> } | null>(null);
  const [busy, setBusy] = useState(false);

  const asked = useRef<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      const r = await listBackups();
      setList(r.backups); setKeepState(r.keep); setPlace(r.place); setError("");
      if (asked.current && !r.backups.some((b) => b.id === asked.current)) { asked.current = null; setSel(null); } // gone: an answer still on its way does not count
      return r.backups;
    } catch (e) { setError(t("backups.loadError", { reason: messageOf(e, t) })); return null; }
  }, [t]);

  const select = useCallback(async (id: string | null) => {
    asked.current = id; setSel(id); setCmp(null); setNotice("");
    if (!id) return;
    try {
      const [b, live] = await Promise.all([readBackup(id), getLiveFiles()]);
      if (asked.current === id) setCmp({ id, backup: Object.fromEntries(b.files.map((f) => [f.name, f.text])), live: Object.fromEntries(live.map((f) => [f.name, f.text])) });
    } catch (e) { if (asked.current === id) setError(t("backups.actionError", { reason: messageOf(e, t) })); }
  }, [t]);

  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    setBusy(true); setError(""); setNotice("");
    try { return await fn(); }
    catch (e) { setError([t("backups.actionError", { reason: messageOf(e, t) }), rollbackText(e, t)].filter(Boolean).join(" ")); return null; }
    finally { setBusy(false); }
  }, [t]);

  const create = (label?: string) => run(async () => { const r = await createBackup(label); await refresh(); await select(r.backup.id); return r.backup; });
  const remove = (id: string) => run(async () => { await deleteBackup(id); setSel(null); setCmp(null); await refresh(); return true; });
  const restore = (id: string) => run(async () => {
    const r = await restoreBackup(id);
    await reloadLive();          // bring editor and hashes to the new live state
    setSel(null); setCmp(null);
    await refresh();
    setNotice(t("backups.restored", { safety: r.safety }));
    return r;
  });
  const setKeep = (n: number) => run(async () => { const s = await saveSettings({ backups: { keep: n } }); setKeepState(s.backups.keep); return true; });

  useEffect(() => { if (enabled) refresh(); }, [enabled]);
  return { enabled, list, keep, place, error, notice, sel, cmp, busy, refresh, select, create, remove, restore, setKeep };
}

/* ---------------------------------------------------------------- List */

export function BackupList() {
  const t = useT();
  const { backups: b } = useEditor();
  const [label, setLabel] = useState("");
  const [keep, setKeep] = useState(String(b.keep));
  useEffect(() => { b.refresh(); if (b.sel) b.select(b.sel); }, []); // the live files may have changed since the comparison
  useEffect(() => { setKeep(String(b.keep)); }, [b.keep]);
  const keepNum = Number(keep);
  const keepOk = Number.isInteger(keepNum) && keepNum >= 1 && keepNum <= 50;
  return (
    <>
      <div className="flex items-center gap-2 px-3 py-2.5 border-b border-slate-800"><h2 className="flex-1 text-sm font-semibold text-slate-100">{t("backups.title")}</h2></div>
      <div className="space-y-2 px-3 py-2 border-b border-slate-800">
        <div className="flex gap-2">
          <input aria-label={t("backups.labelPlaceholder")} placeholder={t("backups.labelPlaceholder")} value={label} maxLength={200}
            onChange={(e) => setLabel(e.target.value)}
            className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-sm outline-none focus:border-sky-500" />
          <Button size="sm" disabled={b.busy} onClick={async () => { if (await b.create(label.trim() || undefined)) setLabel(""); }}>
            <Plus size={14} aria-hidden="true" /> {t("backups.createNow")}
          </Button>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <label htmlFor="bk-keep" className="flex-1">{t("backups.keepLabel")}</label>
          <input id="bk-keep" type="number" min={1} max={50} value={keep} onChange={(e) => setKeep(e.target.value)}
            className="w-16 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100 outline-none focus:border-sky-500" />
          <Button size="sm" disabled={b.busy || !keepOk || keepNum === b.keep} onClick={() => b.setKeep(keepNum)}>{t("backups.keepSave")}</Button>
        </div>
        <p className="text-xs text-slate-500">{t("backups.keepHint")}</p>
      </div>
      {b.error && <p role="alert" className="mx-3 mt-2 rounded-md border border-danger/50 px-3 py-2 text-sm text-danger">{b.error}</p>}
      {b.notice && <p role="status" className="mx-3 mt-2 rounded-md border border-success/50 px-3 py-2 text-sm text-success">{b.notice}</p>}
      <ul className="flex-1 overflow-y-auto py-1" aria-label={t("backups.title")}>
        {b.list.map((m) => (
          <li key={m.id}>
            <button type="button" onClick={() => b.select(m.id)} aria-current={b.sel === m.id ? "true" : undefined}
              className={`block w-full px-3 py-2 text-left ${b.sel === m.id ? "bg-sky-500/15" : "hover:bg-slate-800/60"}`}>
              <span className="flex items-center gap-2">
                <span className="text-sm text-slate-100">{when(m.createdAt)}</span>
                <Pill tone={tone[m.kind]}>{t(`backups.kind.${m.kind}`)}</Pill>
              </span>
              <span className="mt-0.5 block truncate text-xs text-slate-400">{elsewhere(m, b.place) ? t("backups.elsewhere", { place: elsewhere(m, b.place) }) : m.label || t("backups.files", { count: m.files.length })}</span>
            </button>
          </li>
        ))}
        {!b.list.length && !b.error && <li className="p-4 text-sm text-slate-400">{t("backups.empty")}</li>}
      </ul>
    </>
  );
}

/* ---------------------------------------------------------------- Details */

export function BackupDetail() {
  const t = useT();
  const ask = useConfirm();
  const { backups: b } = useEditor();
  const m = b.list.find((x) => x.id === b.sel);
  if (!m) return <div className="p-6 text-sm text-slate-400 text-center">{t("backups.pick")}</div>;
  const from = elsewhere(m, b.place);
  return (
    <>
      <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-800 min-h-[3.5rem]">
        <History size={20} className="text-slate-400" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-slate-100 truncate">{when(m.createdAt)}</h2>
          <p className="text-xs text-slate-500 truncate">{t(`backups.kind.${m.kind}`)}{m.label ? ` · ${m.label}` : ""}</p>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {from && <p className="rounded-md border border-warn/50 px-3 py-2 text-sm text-warn">{t("backups.elsewhere", { place: from })}</p>}
        <ul className="divide-y divide-line-soft rounded-md border border-line-soft text-sm">
          {m.files.map((f) => (
            <li key={f.name} className="flex items-center gap-3 px-3 py-2">
              <span className="font-mono text-slate-100">{f.name}</span>
              <span className="ml-auto font-mono text-xs text-slate-400">{kb(f.size)}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" disabled={b.busy} onClick={async () => {
            if (await ask({ title: t("backups.restore"), message: [from && `${t("backups.elsewhere", { place: from })}.`, t("backups.confirmRestore")].filter(Boolean).join(" "), confirmLabel: t("backups.restore"), cancelLabel: t("confirm.cancel") })) b.restore(m.id);
          }}><RotateCcw size={14} aria-hidden="true" /> {t("backups.restore")}</Button>
          <Button variant="danger" disabled={b.busy} onClick={async () => {
            if (await ask({ title: t("backups.delete"), message: t("backups.confirmDelete"), confirmLabel: t("backups.delete"), cancelLabel: t("confirm.cancel") })) b.remove(m.id);
          }}><Trash2 size={14} aria-hidden="true" /> {t("backups.delete")}</Button>
        </div>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- Comparison (main area) */

export function BackupCompare() {
  const t = useT();
  const { backups: b } = useEditor();
  const [file, setFile] = useState<string | null>(null);
  const [data, setData] = useState(false);
  const cmp = b.cmp && b.cmp.id === b.sel ? b.cmp : null;
  const names = cmp ? [...new Set([...Object.keys(cmp.backup), ...Object.keys(cmp.live)])].sort() : [];
  const cur = file && names.includes(file) ? file : names.find((n) => cmp?.backup[n] !== cmp?.live[n]) || names[0];

  if (!cmp) return <div className="flex-1 text-sm text-slate-400"><div className="border-b border-slate-800 px-2 py-1"><PanelsToggle /></div><p className="p-6">{t("backups.pick")}</p></div>;
  const inB = cur in cmp.backup; const inL = cur in cmp.live;
  let body;
  if (!inB) body = <p className="p-6 text-sm text-warn">{t("backups.compare.onlyLive")}</p>;
  else if (!inL) body = <p className="p-6 text-sm text-warn">{t("backups.compare.onlyBackup")}</p>;
  else {
    const norm = (txt: string) => (data ? comparableText(cur, txt) : txt);
    const lines = diffLines(norm(cmp.live[cur]), norm(cmp.backup[cur]));
    const sum = summarizeDiff(lines);
    const row = { same: "text-slate-400", add: "bg-emerald-400/10 text-emerald-400", del: "bg-rose-400/10 text-rose-400" };
    const mark = { same: " ", add: "+", del: "−" };
    body = !sum.changed ? <p className="p-6 text-sm text-slate-400">{t("backups.compare.same")}</p> : (
      <div className="flex-1 min-h-0 flex flex-col">
        <div className="flex items-center gap-3 px-3 py-1.5 text-xs text-slate-400 border-b border-slate-800">
          <span>{t("backups.compare.hint")}</span>
          <span className="ml-auto font-mono">{t("diff.summary", { add: sum.added, del: sum.removed })}</span>
        </div>
        <div className="flex-1 overflow-auto bg-slate-950/60 py-2 font-mono text-xs leading-relaxed">
          {collapseDiff(lines, 3).map((blk, i) => blk.kind === "skip"
            ? <div key={i} className="px-3 py-1 text-slate-500 italic select-none">… {t("diff.skipped", { count: blk.count })}</div>
            : blk.lines.map((l, k) => (
              <div key={`${i}-${k}`} className={`flex whitespace-pre px-3 ${row[l.type]}`}>
                <span aria-hidden="true" className="w-5 shrink-0 select-none">{mark[l.type]}</span><span>{l.text}</span>
              </div>
            )))}
        </div>
      </div>
    );
  }
  return (
    <div className="flex-1 flex flex-col min-w-0">
      <div className="flex items-center gap-1 px-2 py-1 border-b border-slate-800 overflow-x-auto">
        <PanelsToggle />
        {names.map((n) => (
          <button key={n} type="button" onClick={() => setFile(n)} aria-pressed={cur === n}
            className={`font-mono text-xs px-2 py-1 rounded-md whitespace-nowrap ${cur === n ? "bg-slate-800 text-sky-300" : "text-slate-400 hover:bg-slate-800/60"}`}>
            {n}{cmp.backup[n] !== cmp.live[n] ? " •" : ""}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 whitespace-nowrap pl-3 text-xs text-slate-400">
          <input type="checkbox" checked={data} onChange={(e) => setData(e.target.checked)} /> {t("backups.compare.normalized")}
        </label>
      </div>
      {body}
    </div>
  );
}

/* ---------------------------------------------------------------- Account */

export function UserDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT();
  const auth = useAuth();
  const [name, setName] = useState(auth.user?.name || "");
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [msg, setMsg] = useState<{ kind: string; text: string }>({ kind: "", text: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setName(auth.user?.name || ""); setCurrent(""); setPw(""); setPw2(""); setMsg({ kind: "", text: "" }); } }, [open]);

  const newName = name.trim() && name.trim() !== auth.user?.name ? name.trim() : undefined;
  const newPw = pw || undefined;
  const mismatch = pw !== pw2;
  const submit = async (e?: SyntheticEvent) => {
    e?.preventDefault();
    if (!newName && !newPw) { setMsg({ kind: "err", text: t("user.nothing") }); return; }
    if (mismatch) { setMsg({ kind: "err", text: t("auth.err.mismatch") }); return; }
    setBusy(true); setMsg({ kind: "", text: "" });
    try {
      const s = await changeAccount({ currentPassword: current, ...(newName ? { newUsername: newName } : {}), ...(newPw ? { newPassword: newPw } : {}) });
      if (s.user) auth.updateUser(s.user);
      setCurrent(""); setPw(""); setPw2("");
      setMsg({ kind: "ok", text: t("user.saved") });
    } catch (err) { setMsg({ kind: "err", text: errorText(err) }); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t("user.title")} description={t("user.hint")} size="sm"
      footer={<><Button onClick={() => onOpenChange(false)}>{t("user.close")}</Button><Button variant="primary" onClick={submit} disabled={busy || !current}>{t("user.save")}</Button></>}>
      <form onSubmit={submit} noValidate>
        <Field label={t("auth.username")}>{(p) => <TextInput {...p} value={name} maxLength={64} autoComplete="username" onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label={t("user.currentPassword")}>{(p) => <TextInput {...p} type="password" value={current} maxLength={128} autoComplete="current-password" onChange={(e) => setCurrent(e.target.value)} />}</Field>
        <Field label={t("user.newPassword")}>{(p) => <TextInput {...p} type="password" value={pw} maxLength={128} autoComplete="new-password" onChange={(e) => setPw(e.target.value)} />}</Field>
        <Field label={t("user.newPasswordRepeat")}>{(p) => <TextInput {...p} type="password" value={pw2} maxLength={128} autoComplete="new-password" onChange={(e) => setPw2(e.target.value)} />}</Field>
        {msg.text && <p role={msg.kind === "err" ? "alert" : "status"} className={`rounded-md border px-3 py-2 text-sm ${msg.kind === "err" ? "border-danger/50 text-danger" : "border-success/50 text-success"}`}>{msg.text}</p>}
        <button type="submit" className="sr-only" tabIndex={-1}>{t("user.save")}</button>
      </form>
    </Dialog>
  );
}
