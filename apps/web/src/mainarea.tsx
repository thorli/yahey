// Main area: preview, YAML, changes and check.
import React from "react";
import { Copy, Check, Download, ExternalLink, Pencil, Upload, RotateCcw, Power } from "lucide-react";
import { collapseDiff, isYamlName, patchIds } from '@hpe/core';
import { fileDiff, resolveView } from './yamlview';
import type { FileDiff, Published, YamlView, YamlViewMode } from './yamlview';
import { shortHash, useDebug } from './debug';
import { useT, useEditor } from './context';
import type { Selection } from './context';
import { IconBtn } from './forms-ui';
import { Preview } from './preview';
import { TrialBar, applyTrial } from './templates-ui';
import { useBoardActions } from './board-actions';
import { pendingOf, useSync } from './sync';
import { PanelsToggle } from './nav';
import { CheckPane, WarnCount } from './check-ui';
import { useAuth } from './auth';
import { FolderHint } from './homepage-status';
import { YamlEditDialog } from './yaml-edit';
import { restartHomepage, saveSettings, messageOf } from './api';
import { Button, Dialog, cx, useConfirm } from './ui';

/* Tabs: the selected one is in the accent color with a 3 px bar that sits flush on the divider line below */
const tabCls = (on: boolean) => `relative whitespace-nowrap px-3 py-2 text-sm font-medium transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:rounded-t-[3px] ${on ? "text-accent after:bg-accent" : "text-muted hover:text-fg"}`;
const VIEWS = [["preview", "ui.preview"], ["code", "ui.yaml"], ["diff", "ui.changes"], ["check", "nav.check"]] as const;
const barBtn = "flex items-center gap-1.5 text-sm px-2.5 h-8 rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800 whitespace-nowrap";

function RestartButton() {
  const t = useT();
  const { restartNeeded, setRestartNeeded, refreshHomepage } = useAuth();
  const ask = useConfirm();
  const [state, setState] = React.useState<"idle" | "busy" | "done" | "starting">("idle");
  const [error, setError] = React.useState("");
  const [down, setDown] = React.useState(false);
  React.useEffect(() => { if (state !== "done" && state !== "starting") return; const id = setTimeout(() => setState("idle"), 4000); return () => clearTimeout(id); }, [state]);
  const run = async () => {
    if (!(await ask({ title: t("restart.button"), message: t("restart.ask"), confirmLabel: t("restart.confirm"), cancelLabel: t("confirm.cancel"), danger: false }))) return;
    setState("busy");
    try {
      const r = await restartHomepage();
      setRestartNeeded(r.restartNeeded); setDown(r.state === "down");
      setState(r.state === "down" ? "idle" : r.state === "starting" ? "starting" : "done");
      refreshHomepage().catch(() => {}); // only adds hints
    }
    catch (e) { setError(messageOf(e, t)); setState("idle"); }
  };
  const label = t(state === "busy" ? "restart.busy" : state === "done" ? "restart.done" : state === "starting" ? "restart.starting" : "restart.button");
  return (
    <>
      <button type="button" onClick={run} disabled={state === "busy"} title={label} className={cx(barBtn, "disabled:opacity-60", restartNeeded && "!border-accent !text-accent")}>
        {state === "done" ? <Check size={14} aria-hidden="true" /> : <Power size={14} aria-hidden="true" />}
        <span role="status" className={state === "idle" && !restartNeeded ? "bar-label" : ""}>{label}</span>
      </button>
      <Dialog open={!!error} onOpenChange={(open) => { if (!open) setError(""); }} title={t("restart.failed")} size="sm" footer={<Button onClick={() => setError("")}>{t("publish.close")}</Button>}>
        <p role="alert" className="break-words text-sm text-fg">{error}</p>
      </Dialog>
      <Dialog open={down} onOpenChange={setDown} title={t("restart.down")} size="sm" footer={<Button onClick={() => setDown(false)}>{t("publish.close")}</Button>}>
        <p role="alert" className="text-sm text-fg">{t("restart.downHint")}</p>
      </Dialog>
    </>
  );
}

/** After an upload, until homepage was restarted or the note is closed */
function RestartHint() {
  const t = useT();
  const { restartNeeded, setRestartNeeded } = useAuth();
  const [error, setError] = React.useState("");
  const place = React.useRef<HTMLDivElement>(null); // takes the focus when the button that had it is gone
  const dismiss = async () => {
    setError("");
    try { await saveSettings({ restartNeeded: false }); setRestartNeeded(false); place.current?.focus(); }
    catch (e) { setError(t("restart.dismissFailed", { message: messageOf(e, t) })); }
  };
  return (
    <div role="status" ref={place} tabIndex={-1} className="outline-none">
      {restartNeeded && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-2">
          <div className="min-w-0 flex-1 basis-60">
            <p className="text-sm text-fg">{t("restart.needed")}</p>
            {error && <p className="text-[0.8125rem] text-danger [overflow-wrap:anywhere]">{error}</p>}
          </div>
          <Button size="sm" onClick={dismiss}>{t("dialog.close")}</Button>
        </div>
      )}
    </div>
  );
}

/* File selection for the YAML and Changes views */
function FileChips({ files, outFile, setOutFile, changed: marked }: { files: Record<string, string>; outFile: string; setOutFile: (f: string) => void; changed: ReadonlySet<string> }) {
  const t = useT();
  return (
    <div className="relative flex items-center gap-1 px-3 py-1.5 border-b border-slate-800 overflow-x-auto">
      {Object.keys(files).map((f) => {
        const changed = marked.has(f);
        return (
          <button key={f} type="button" onClick={() => setOutFile(f)} aria-pressed={outFile === f} title={changed ? t("out.modified") : undefined}
            className={`inline-flex items-center gap-1.5 font-mono text-xs px-2 py-1 rounded-md whitespace-nowrap ${outFile === f ? "bg-slate-800 text-sky-300" : "text-slate-400 hover:bg-slate-800/60"}`}>
            {changed && <i aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-warn" />}
            {f}
            {changed && <span className="sr-only"> ({t("out.modified")})</span>}
          </button>
        );
      })}
    </div>
  );
}

/* Comparison: imported original file against the current output */
function ChangesPane({ diff, debug }: { diff: FileDiff | null; debug: boolean }) {
  const t = useT();
  if (!diff) return <div className="flex-1 p-6 text-sm text-slate-400">{t("diff.noOriginal")}</div>;
  const { exact, published } = diff;
  const sum = { added: diff.added, removed: diff.removed };
  if (!diff.changed) return <div className="flex-1 p-6 text-sm text-slate-400">{t("diff.none")}</div>;
  const blocks = collapseDiff(diff.lines, 3);
  const row = { same: "text-slate-400", add: "bg-emerald-400/10 text-emerald-400", del: "bg-rose-400/10 text-rose-400" };
  const mark = { same: " ", add: "+", del: "−" };
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {exact && published && !published.preserved && <div role="alert" className="px-3 py-1.5 text-xs text-amber-400 bg-amber-950/30 border-b border-amber-900/50">{t("out.notPreserved")}</div>}
      <div className="flex items-center gap-3 px-3 py-1.5 text-xs text-slate-400 border-b border-slate-800">
        <span>{t("diff.intro")} · {exact ? t("diff.noteExact") : t("diff.note")}</span>
        {debug && <span className="font-mono text-warn">{exact ? "exact" : "normalized"}{published ? ` · preserved: ${published.preserved ? "yes" : "no"}` : ""}</span>}
        <span className="ml-auto font-mono">{t("diff.summary", { add: sum.added, del: sum.removed })}</span>
      </div>
      <div className="flex-1 overflow-auto bg-slate-950/60 py-2 font-mono text-xs leading-relaxed">
        {blocks.map((b, i) => b.kind === "skip"
          ? <div key={i} className="px-3 py-1 text-slate-500 italic select-none">… {t("diff.skipped", { count: b.count })}</div>
          : b.lines.map((l, k) => (
            <div key={`${i}-${k}`} className={`flex whitespace-pre px-3 ${row[l.type]}`}>
              <span aria-hidden="true" className="w-5 shrink-0 select-none">{mark[l.type]}</span>
              <span>{l.text}</span>
              {l.type !== "same" && <span className="sr-only">{` (${t(l.type === "add" ? "diff.added" : "diff.removed")})`}</span>}
            </div>
          )))}
      </div>
    </div>
  );
}

export function MainArea() {
  const t = useT();
  const { startOver } = useBoardActions();
  const sync = useSync();
  const server = !!sync?.enabled;
  const { cfg, files, selected, setSelected, setNav, ui, setUi, outFile, setOutFile,
    viewMode, setViewMode, setImportOpen, copy, download, copied, trial } = useEditor();
  const shownCfg = React.useMemo(() => (trial ? applyTrial(cfg, trial, t) : cfg), [cfg, trial, t]);
  const rawFile: string | undefined = (cfg.raw || {})[outFile];
  const snapFile: string | undefined = (cfg.snap || {})[outFile];
  const generated = (files as Record<string, string>)[outFile];
  /* Unchanged since the import: show the original text, comments stay where they are. */
  const edited = cfg.edited?.[outFile] !== undefined;
  const untouched = !!rawFile && snapFile === generated && !edited;
  const facts = { hasRaw: !!rawFile, hasSnap: snapFile !== undefined, untouched, yaml: isYamlName(outFile), edited };
  const view = VIEWS.find(([v]) => v === ui.mainView)?.[0] ?? "preview";
  /* Difference of the shown file against its original, for the YAML tab (result of the publication) and the Changes tab.
     Only needed while one of these views is visible, and it may lag behind while typing in large files. */
  const needDiffs = view === "code" || view === "diff";
  const shown = React.useDeferredValue(React.useMemo(() => ({ cfg, files: files as Record<string, string> }), [cfg, files]));
  const diff = React.useMemo<FileDiff | null>(() => {
    const c = shown.cfg;
    return needDiffs ? fileDiff(outFile, c.raw?.[outFile], c.snap?.[outFile], shown.files[outFile], patchIds(c, outFile), c.edited?.[outFile]) : null;
  }, [needDiffs, shown, outFile]);
  const serverPending = sync?.enabled ? sync.pending : null;
  const changed = React.useMemo(() => new Set((serverPending ?? (needDiffs ? pendingOf(shown.cfg, shown.files) : [])).filter((p) => p.edited || !p.isNew).map((p) => p.name)), [serverPending, needDiffs, shown]);
  const published = diff ? diff.published : null;
  const { dashboardUrl, canRestart } = useAuth();
  /* Debug mode: raw generator output, split view and technical hints are not visible otherwise */
  const debug = useDebug().on;
  const split = debug && ui.split;
  const effectiveView = resolveView(viewMode, facts, debug);
  const shownText = effectiveView === "raw" ? rawFile : effectiveView === "result" && published ? published.text : generated;
  const showPreview = view === "preview" || (split && view === "code");
  const showCode = view === "code";
  /* Arrow keys, Home and End move between the tabs and select them */
  const onTabKey = (e: React.KeyboardEvent) => {
    const i = VIEWS.findIndex(([v]) => v === view);
    const next = e.key === "ArrowRight" ? (i + 1) % VIEWS.length : e.key === "ArrowLeft" ? (i + VIEWS.length - 1) % VIEWS.length : e.key === "Home" ? 0 : e.key === "End" ? VIEWS.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    setUi({ mainView: VIEWS[next][0] });
    document.getElementById(`main-tab-${VIEWS[next][0]}`)?.focus();
  };

  return (
    <div className="flex-1 flex flex-col min-w-0">
      <div className="relative flex flex-wrap items-center gap-x-1 px-2 bg-slate-950 border-b border-line-soft overflow-x-auto [scrollbar-width:thin] [container-type:inline-size]">
        <PanelsToggle />
        <div data-guide="views" className="flex items-center gap-1" role="tablist" aria-label={t("nav.areas")} onKeyDown={onTabKey}>
          {VIEWS.map(([v, key]) => (
            <button key={v} id={`main-tab-${v}`} role="tab" aria-selected={view === v} aria-controls="main-panel" tabIndex={view === v ? 0 : -1}
              onClick={() => setUi({ mainView: v })} className={`bar-tab ${tabCls(view === v)}`}>{t(key)}{v === "check" && <WarnCount />}</button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5 py-1 pl-2">
          {debug && (
            <button onClick={() => setUi({ split: !ui.split })} title={t("ui.splitHint")} aria-pressed={!!ui.split}
              className={`flex items-center text-sm px-2.5 h-8 rounded-md border whitespace-nowrap ${ui.split ? "border-sky-700 text-sky-300" : "border-slate-700 text-slate-300 hover:bg-slate-800"}`}>{t("ui.split")}</button>
          )}
          <button onClick={() => setImportOpen(true)} title={t("action.import")} className={barBtn}><Upload size={14} /><span className="bar-label">{t("action.import")}</span></button>
          <button onClick={startOver} title={server ? t("sync.reload") : t("action.reset")} className={barBtn}><RotateCcw size={14} /><span className="bar-label">{server ? t("sync.reload") : t("action.reset")}</span></button>
          {canRestart && <RestartButton />}
          {dashboardUrl && (
            <a href={dashboardUrl} target="_blank" rel="noreferrer" title={t("header.dashboard")} className={barBtn}>
              <ExternalLink size={14} aria-hidden="true" /><span className="bar-label">{t("header.dashboard")}</span>
            </a>
          )}
        </div>
      </div>

      <RestartHint />
      <FolderHint />
      {(view === "code" || view === "diff") && <FileChips files={files} outFile={outFile} setOutFile={setOutFile} changed={changed} />}

      {/* Split (debug only): preview on the left, code on the right, side by side */}
      <div id="main-panel" data-guide="preview" role="tabpanel" aria-labelledby={`main-tab-${view}`} className={`flex-1 min-h-0 flex ${split && showCode ? "flex-row" : "flex-col"}`}>
        {showPreview && (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <TrialBar />
            <div className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:stable]">
              <Preview cfg={shownCfg} selected={selected} onSelect={(sel: Selection | null) => { setSelected(sel); setNav("dash"); setUi({ collapsed: false }); }} />
            </div>
          </div>
        )}

        {showCode && (
          <div className={`${split ? "w-1/2 shrink-0 border-l border-line-soft" : "flex-1"} flex min-w-0 min-h-0 flex-col`}>
            <CodePane outFile={outFile} shownText={shownText} rawFile={rawFile} snapFile={snapFile} generated={generated} untouched={untouched} published={published} diff={diff}
              debug={debug} onShowChanges={() => setUi({ mainView: "diff" })}
              effectiveView={effectiveView} setViewMode={setViewMode} copy={copy} download={download} copied={copied} />
          </div>
        )}

        {view === "diff" && <ChangesPane diff={diff} debug={debug} />}
        {view === "check" && <CheckPane />}
      </div>
    </div>
  );
}

/* Technical hints (debug mode only): length, ids and patch status of the shown texts */
const sizeOf = (text: string | null | undefined) => (text == null ? "–" : `${text === "" ? 0 : text.replace(/\r\n?/g, "\n").split("\n").length} lines / ${new Blob([text]).size} B`);
function debugParts({ effectiveView, rawFile, snapFile, generated, shownText, untouched, published, diff }: {
  effectiveView: YamlView; rawFile?: string; snapFile?: string; generated?: string; shownText?: string; untouched: boolean; published: Published | null; diff: FileDiff | null;
}) {
  const parts = [`view=${effectiveView}`, `shown: ${sizeOf(shownText)}`];
  if (rawFile !== undefined) parts.push(`raw: ${sizeOf(rawFile)} #${shortHash(rawFile)}`);
  if (snapFile !== undefined) parts.push(`base: #${shortHash(snapFile)}`);
  parts.push(`gen: ${sizeOf(generated)} #${shortHash(generated || "")}`);
  if (rawFile !== undefined) parts.push(`untouched: ${untouched ? "yes" : "no"}`);
  if (published) parts.push(`preserved: ${published.preserved ? "yes" : "no"}`);
  if (diff) parts.push(`diff: ${diff.exact ? "exact" : "normalized"} +${diff.added} -${diff.removed}`);
  return parts;
}
function DebugLine({ parts }: { parts: string[] }) {
  return (
    <div data-debug-info className="flex flex-wrap gap-x-4 gap-y-0.5 border-b border-line-soft bg-warn/5 px-3 py-1 font-mono text-xs text-warn">
      {parts.map((p) => <span key={p}>{p}</span>)}
    </div>
  );
}

/* Code view, used in the tab and in the split view. */
interface CodePaneProps {
  outFile: string; shownText: string | undefined; rawFile: string | undefined; snapFile: string | undefined; generated: string; untouched: boolean;
  published: Published | null; diff: FileDiff | null; debug: boolean; onShowChanges?: () => void; effectiveView: YamlView;
  setViewMode: (m: YamlViewMode) => void; copy: (text: string, which: string) => Promise<void>; download: (text: string, name: string) => void; copied: string;
}
function CodePane({ outFile, shownText, rawFile, snapFile, generated, untouched, published, diff, debug, onShowChanges, effectiveView, setViewMode, copy, download, copied }: CodePaneProps) {
  const t = useT();
  const [editing, setEditing] = React.useState(false);
  const viewBtn = (on: boolean, enabled: boolean) => `text-xs px-2 py-0.5 rounded ${on ? "bg-slate-800 text-sky-300" : enabled ? "text-slate-400 hover:bg-slate-800/60" : "text-slate-500 cursor-not-allowed"}`;
  return (
  <>
    <div className="flex flex-wrap items-center gap-2 px-3 py-1 bg-slate-950/80 border-b border-slate-800">
      <span className="font-mono text-xs text-slate-300">{outFile}</span>
      {rawFile && !untouched && effectiveView !== "raw" && (
        <span className="text-xs text-amber-400/80">{t("out.modified")}</span>
      )}
      {diff && diff.changed && onShowChanges && (
        <button type="button" onClick={onShowChanges} title={t("out.showChanges")} aria-label={`${t("out.showChanges")}: ${t("diff.summary", { add: diff.added, del: diff.removed })}`}
          className="inline-flex items-center gap-1 rounded-full bg-warn/15 px-2 font-mono text-xs leading-5 text-warn hover:bg-warn/25 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
          <span>+{diff.added}</span><span>−{diff.removed}</span>
        </button>
      )}
      {effectiveView === "result" && published && !published.preserved && (
        <span role="alert" className="text-xs text-amber-400">{t("out.notPreserved")}</span>
      )}
      <div className="ml-auto flex items-center gap-1">
        <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs text-accent hover:bg-slate-800/60"><Pencil size={12} aria-hidden="true" />{t("edit.button")}</button>
        <button onClick={() => rawFile && setViewMode("raw")} disabled={!rawFile} title={rawFile ? "" : t("out.noOriginal")} className={viewBtn(effectiveView === "raw", !!rawFile)}>{t("out.original")}</button>
        {published && <button onClick={() => setViewMode("result")} title={t("out.resultHint")} className={viewBtn(effectiveView === "result", true)}>{t("out.result")}</button>}
        {(debug || (!rawFile && !published)) && (
          <button onClick={() => setViewMode("gen")} title={t("out.generatedHint")} className={viewBtn(effectiveView === "gen", true)}>{t("out.generated")}</button>
        )}
        <IconBtn title={t("tip.copy")} onClick={() => copy(shownText ?? "", outFile)}>{copied === outFile ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}</IconBtn>
        <IconBtn title={t("tip.download")} onClick={() => download(shownText ?? "", outFile)}><Download size={13} /></IconBtn>
      </div>
    </div>
    {editing && <YamlEditDialog file={outFile} onClose={() => setEditing(false)} />}
    {debug && <DebugLine parts={debugParts({ effectiveView, rawFile, snapFile, generated, shownText, untouched, published, diff })} />}
    <pre className="flex-1 overflow-auto p-3 text-xs leading-relaxed font-mono text-slate-300 bg-slate-950/60 whitespace-pre">{shownText}</pre>
  </>
  );
}
