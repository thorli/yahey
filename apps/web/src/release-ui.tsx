// Release notes inside YAHEY!: the dialog, the note after an update that there is something new, and the one about a newer version.
import React from "react";
import { newerThan } from "@hpe/core";
import { Bell, BellOff, ChevronRight } from "lucide-react";
import { api, messageOf } from "./api";
import { useAuth } from "./auth";
import { store, UI_KEY, useEditor, useT } from "./context";
import { CopyBox } from "./copy-box";
import { isNewer } from "./homepage-status";
import type { Release } from "./release-notes";
import { Button, Dialog, Switch } from "./ui";

const SEEN_KEY = "hpe:release-seen";
const CLOSED_KEY = "hpe:release-closed";
const UPDATE = "docker compose pull && docker compose up -d";
/* Read while this file loads: the editor itself writes the key shortly after it starts */
const usedBefore = store.load(UI_KEY).then((ui) => ui !== null);

/** The version whose notes were read last if `version` is newer, "" if it is unknown, null = nothing to tell.
    A browser that never opened YAHEY! has missed nothing. */
export const newsSince = (version: string, seen: string | null, used: boolean): string | null =>
  seen ? (newerThan(version, seen) ? seen : null) : used ? "" : null;

export function useReleaseNews(version: string) {
  const [since, setSince] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!version) return;
    let stale = false;
    Promise.all([store.load<string>(SEEN_KEY), usedBefore]).then(([seen, used]) => {
      if (stale) return;
      const news = newsSince(version, seen, used);
      setSince(news);
      if (!seen && news === null) void store.save(SEEN_KEY, version);
    });
    return () => { stale = true; };
  }, [version]);
  const markRead = () => { if (since !== null) { void store.save(SEEN_KEY, version); setSince(null); } };
  return { since, markRead };
}

/** What the server knows about newer versions. autoCheck: null = the user was not asked yet */
export interface ReleaseView { autoCheck: boolean | null; checkedAt: string | null; failed: boolean; releases: Release[] }
/** The releases after `version`, newest first. A build that is no release has none. */
export const releasesAfter = (version: string, view: ReleaseView | null): Release[] =>
  (view?.releases ?? []).filter((r) => isNewer(r.version, version)).sort((a, b) => (newerThan(a.version, b.version) ? -1 : 1));
/** What the note next to the help button says. `closed`: the version the user does not want to be told about */
export const releaseNote = (latest: string, closed: string, since: string | null, view: ReleaseView | null): "available" | "news" | "ask" | null =>
  latest && latest !== closed ? "available" : since !== null ? "news" : view && view.autoCheck === null ? "ask" : null;

/** Only if the versions can be compared: neither a build without a number nor an empty list says anything */
export const upToDate = (version: string, view: ReleaseView | null): boolean =>
  !!view?.checkedAt && !view.failed && view.releases.some((r) => r.version === version || isNewer(version, r.version)) && !releasesAfter(version, view).length;

/** Newer versions: null without a server or before it answered */
export function useReleaseCheck(version: string) {
  const { mode, session } = useAuth();
  const [view, setView] = React.useState<ReleaseView | null>(null);
  const [closed, setClosed] = React.useState<string | null>(null); // null = not read yet
  React.useEffect(() => { store.load<string>(CLOSED_KEY).then((v) => setClosed(v ?? "")); }, []);
  // Nobody misses this when it fails: the menu then shows the release notes as without a server
  React.useEffect(() => { if (mode === "server") api<ReleaseView>("/api/release").then(setView, () => {}); }, [mode, session]);
  const hide = (v: string) => { setClosed(v); void store.save(CLOSED_KEY, v); };
  const ready = closed === null ? null : view;
  const after = releasesAfter(version, ready);
  return { view: ready, setView, after, latest: after[0]?.version ?? "", closed: closed ?? "", hide };
}
export type ReleaseCheck = ReturnType<typeof useReleaseCheck>;

/* The Markdown our release notes use. Everything else, HTML and other addresses included, stays visible as text. */
const INLINE = /(\*\*.+?\*\*|`[^`]+`|\*[^*\s][^*]*\*|\[[^\]]+\]\(https:\/\/[^\s)]+\))/;
function inline(text: string): React.ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (i % 2 === 0) return part;
    if (part.startsWith("**")) return <strong key={i} className="font-semibold text-fg">{inline(part.slice(2, -2))}</strong>;
    if (part.startsWith("`")) return <code key={i} className="rounded bg-sunken px-1 font-mono text-[0.8125rem]">{part.slice(1, -1)}</code>;
    if (part.startsWith("*")) return <em key={i}>{inline(part.slice(1, -1))}</em>;
    const [, label, href] = /^\[(.+)\]\((.+)\)$/.exec(part)!;
    return <a key={i} href={href} target="_blank" rel="noreferrer" className="text-accent underline">{inline(label)}</a>;
  });
}

/** The section "Updating" of release notes, "" if there is none */
export const updatingOf = (text: string): string => /^## Updating[ \t]*\r?\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text)?.[1].trim() ?? "";

/** Release notes without their title and without "Images", which describes the files attached on GitHub */
export function Notes({ text }: { text: string }) {
  const out: React.ReactNode[] = [];
  let items: React.ReactNode[] = [];
  const endList = () => { if (items.length) out.push(<ul key={out.length} className="my-2 list-disc space-y-1.5 pl-5">{items}</ul>); items = []; };
  let skip = false;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("## ")) skip = line.trim() === "## Images";
    if (skip || line.startsWith("# ")) continue;
    if (line.startsWith("- ")) { items.push(<li key={items.length}>{inline(line.slice(2))}</li>); continue; }
    endList();
    if (line.startsWith("## ")) out.push(<h4 key={out.length} className="mt-4 font-semibold text-fg">{inline(line.slice(3))}</h4>);
    else if (line.trim()) out.push(<p key={out.length} className="my-2">{inline(line)}</p>);
  }
  endList();
  return <div className="text-fg-2">{out}</div>;
}

/** Next to the notes: how to update, and whether YAHEY! looks for new versions */
function CheckPanel({ check: { view, setView, after, latest }, version }: { check: ReleaseCheck; version: string }) {
  const t = useT();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const place = React.useRef<HTMLDivElement>(null); // takes the focus when the buttons of the question are gone
  if (!view) return null;
  const send = async (path: string, method: string, body?: unknown) => {
    setBusy(true); setError("");
    try { setView(await api<ReleaseView>(path, { method, body })); } catch (e) { setError(messageOf(e, t)); } finally { setBusy(false); }
  };
  const auto = (autoCheck: boolean) => send("/api/release", "PUT", { autoCheck });
  const answer = async (yes: boolean) => { await auto(yes); place.current?.focus(); };
  const readFirst = after.map((r) => ({ ...r, notes: updatingOf(r.notes) })).filter((r) => r.notes);
  return (
    <aside className="space-y-5 max-md:order-first">
      {latest && (
        <section>
          <h3 className="font-semibold text-fg">{t("release.update")}</h3>
          <p className="mt-1 text-fg-2">{t("release.updateHow")}</p>
          <CopyBox text={UPDATE} />
          <p className="mt-2 text-xs text-muted">{t("release.updateHint")}</p>
          {readFirst.length > 0 && <h3 className="mt-4 font-semibold text-fg">{t("release.readFirst")}</h3>}
          {readFirst.map((r) => <div key={r.version} lang="en"><h4 className="mt-2 text-xs font-medium text-muted">YAHEY! {r.version}</h4><Notes text={r.notes} /></div>)}
        </section>
      )}
      <div ref={place} tabIndex={-1} className="rounded-lg border border-line-soft p-3 outline-none">
        {view.autoCheck === null ? (
          <>
            <p className="font-medium text-fg">{t("release.question")}</p>
            <p className="mt-1 text-xs text-muted">{t("release.questionMore")}</p>
            <div className="mt-3 flex gap-2">
              <Button size="sm" disabled={busy} onClick={() => answer(true)}>{t("release.yes")}</Button>
              <Button size="sm" disabled={busy} onClick={() => answer(false)}>{t("release.no")}</Button>
            </div>
          </>
        ) : <Switch checked={view.autoCheck} disabled={busy} onCheckedChange={auto} label={t("release.auto")} hint={t("release.autoHint")} />}
        <div role="status" className="mt-3 text-xs text-muted">
          {error ? <p className="text-danger">{error}</p> : <>
            {view.failed && <p className="text-danger">{t("release.checkFailed")}</p>}
            {!view.failed && view.checkedAt && <p className="text-fg">{latest ? t("release.availableLong", { version: latest }) : upToDate(version, view) ? t("release.upToDate") : ""}</p>}
            <p>{view.checkedAt ? t("catalog.checkedAt", { date: new Date(view.checkedAt).toLocaleString() }) : t("catalog.notChecked")}</p>
          </>}
        </div>
        <Button size="sm" className="mt-2" disabled={busy} onClick={() => send("/api/release/check", "POST")}>{t("release.check")}</Button>
      </div>
    </aside>
  );
}

/** `since`: as in newsSince(), null when opened without news */
export function ReleaseDialog({ open, version, since, check, onOpenChange, onCloseAutoFocus }: {
  open: boolean; version: string; since: string | null; check: ReleaseCheck; onOpenChange: (open: boolean) => void; onCloseAutoFocus: (e: Event) => void;
}) {
  const t = useT();
  const { langName } = useEditor();
  const [all, setAll] = React.useState<Release[] | null>(null);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    if (!open || all) return;
    setFailed(false);
    import("./release-notes").then((m) => setAll(m.RELEASES), () => setFailed(true));
  }, [open, all]);
  const list = (all ?? []).filter((r) => !version || !newerThan(r.version, version)); // notes of a release in the making stay out
  const { after, latest, closed } = check;
  const hidden = latest === closed;
  const isFresh = (r: Release, i: number) => (i === 0 && !latest) || (!!since && newerThan(r.version, since));
  const older = list.filter((r, i) => !isFresh(r, i));
  return (
    <Dialog open={open} onOpenChange={onOpenChange} onCloseAutoFocus={onCloseAutoFocus} size={check.view ? "xl" : "md"}
      title={latest ? t("release.availableLong", { version: latest }) : since === null ? t("help.releases") : t("release.title", { version })}
      description={latest ? t("release.installed", { version }) : since ? t("release.from", { version: since }) : undefined}
      footer={<>
        {latest && <Button className="mr-auto" onClick={() => check.hide(hidden ? "" : latest)}>{hidden ? <Bell size={14} aria-hidden="true" /> : <BellOff size={14} aria-hidden="true" />}{t(hidden ? "release.unhide" : "release.hide", { version: latest })}</Button>}
        <Button onClick={() => onOpenChange(false)}>{t("dialog.close")}</Button>
      </>}>
      <div className={check.view ? "grid gap-6 md:grid-cols-[minmax(0,1fr)_20rem]" : undefined}>
        <div className="min-w-0">
          {failed && <p role="alert" className="text-danger">{t("release.loadError")}</p>}
          {all && langName !== "english" && <p className="mb-3 text-xs text-muted">{t("release.englishOnly")}</p>}
          {[...after, ...list.filter(isFresh)].map((r) => (
            <section key={r.version} lang="en" className="mb-6">
              <h3 className="text-base font-semibold text-fg">YAHEY! {r.version}</h3>
              <Notes text={r.notes} />
            </section>
          ))}
          {older.length > 0 && (
            <section className="border-t border-line-soft pt-4">
              <h3 className="mb-1 text-sm font-medium text-muted">{t("release.older")}</h3>
              {older.map((r) => (
                <details key={r.version} lang="en" className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-md py-1.5 text-fg hover:text-accent [&::-webkit-details-marker]:hidden">
                    <ChevronRight size={16} className="shrink-0 text-muted group-open:rotate-90" aria-hidden="true" />YAHEY! {r.version}
                  </summary>
                  <div className="pb-3 pl-[1.375rem]"><Notes text={r.notes} /></div>
                </details>
              ))}
            </section>
          )}
        </div>
        <CheckPanel check={check} version={version} />
      </div>
    </Dialog>
  );
}
