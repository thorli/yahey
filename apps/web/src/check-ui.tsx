// The check in the main area: possible mistakes in the current version, a click opens the place.
import { AlertTriangle, ChevronRight, Info } from "lucide-react";
import { reachTargets } from "@hpe/core";
import type { Finding } from "@hpe/core";
import { checkLinks, messageOf } from "./api";
import { useAuth } from "./auth";
import { useEditor, useT } from "./context";
import { setReachState, useFindings, useReach, useWarnCount } from "./findings";
import type { Reach } from "./findings";
import { resolveIcon } from "./preview";
import { AREA_BAR, Button } from "./ui";

/** Whether the browser can show a picture, as the dashboard would load it */
const loads = (url: string) => new Promise<boolean>((resolve) => {
  const img = new Image();
  const timer = setTimeout(() => resolve(false), 15_000);
  const done = (ok: boolean) => { clearTimeout(timer); resolve(ok); };
  img.onload = () => done(true); img.onerror = () => done(false);
  img.src = url;
});
/** The number of probable mistakes beside the name of the tab */
export function WarnCount() {
  const t = useT();
  const count = useWarnCount();
  if (!count) return null;
  return (
    <>
      <span aria-hidden="true" className="ml-1.5 inline-block min-w-4 rounded-full bg-warn px-1 text-center text-[0.6875rem] font-semibold leading-4 text-surface">{count > 99 ? "99+" : count}</span>
      <span className="sr-only">{t("check.count", { count })}</span>
    </>
  );
}

/** A finding in the list: a click opens its place, the list stays beside it */
function FindingRow({ finding: f, text }: { finding: Finding; text: string }) {
  const t = useT();
  const { nav, setNav, setUi, selected, setSelected, settingsCat, setSettingsCat, infoSel, setInfoSel } = useEditor();
  const open = () => {
    setUi({ collapsed: false });
    if (f.settingsCat) { setSettingsCat(f.settingsCat); return; }
    setNav("dash");
    if (f.infoId) setInfoSel(f.infoId);
    else if (f.groupId) setSelected({ groupId: f.groupId, itemId: f.itemId ?? null });
  };
  const on = f.settingsCat ? f.settingsCat === settingsCat : nav !== "dash" ? false : f.infoId ? f.infoId === infoSel : !!f.groupId && selected?.groupId === f.groupId && selected.itemId === (f.itemId ?? null);
  const Icon = f.level === "warn" ? AlertTriangle : Info;
  return (
    <li>
      <button type="button" onClick={open} aria-current={on ? "true" : undefined}
        className={`flex w-full gap-2 rounded-md px-2 py-2 text-left text-sm ${on ? "bg-sky-500/15" : "hover:bg-slate-800"}`}>
        <Icon size={15} aria-hidden="true" className={`mt-0.5 shrink-0 ${f.level === "warn" ? "text-warn" : "text-muted"}`} />
        <span className="min-w-0 break-words">
          <span className="font-medium">{f.params.name || t("item.unnamed")}</span>
          <span className="block text-[0.8125rem] leading-snug text-muted">{text}</span>
        </span>
      </button>
    </li>
  );
}

export function CheckPane() {
  const t = useT();
  const { cfg } = useEditor();
  const { mode, imageDirs } = useAuth();
  const { reach, progress, error } = useReach();
  const findings = useFindings();
  const runReach = async () => {
    const targets = reachTargets(cfg);
    /* a path in homepage's own folder is only known when that folder is set in the connection */
    const icons = targets.icons.flatMap((icon) => { const url = resolveIcon(icon, imageDirs)?.url; return url ? [{ icon, url }] : []; });
    const total = targets.links.length + icons.length;
    let done = 0; let over = false; // after an error pictures still loading must not bring the progress back
    const step = (n: number) => { if (over) return; done += n; setReachState({ progress: { done, total } }); };
    setReachState({ error: "" }); step(0);
    try {
      const missing = new Set<string>(); const links: Reach["links"] = {};
      await Promise.all([
        ...icons.map(async ({ icon, url }) => { if (!(await loads(url))) missing.add(icon); step(1); }),
        (async () => {
          for (let i = 0; i < targets.links.length; i += 20) {
            const part = targets.links.slice(i, i + 20);
            Object.assign(links, await checkLinks(part)); step(part.length);
          }
        })(),
      ]);
      setReachState({ reach: { links, icons: missing } });
    } catch (e) { setReachState({ error: messageOf(e, t) }); }
    finally { over = true; setReachState({ progress: null }); }
  };
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-3xl">
        {mode === "server" && (
          <div className="px-4 pt-3">
            <Button size="sm" onClick={runReach} disabled={!!progress}>{progress ? t("check.reachBusy", { done: String(progress.done), total: String(progress.total) }) : t("check.reach")}</Button>
            <p role="status" className="mt-1.5 text-[0.8125rem] leading-snug text-muted">{t(reach && !progress ? "check.reachDone" : "check.reachHint")}</p>
            {error && <p role="alert" className="mt-1.5 text-[0.8125rem] leading-snug text-danger">{error}</p>}
          </div>
        )}
        <p className="px-4 py-3 text-[0.8125rem] leading-snug text-muted">{t(findings.length ? "check.intro" : "check.none")}</p>
        {(["warn", "info"] as const).map((level) => {
          const list = findings.filter((f) => f.level === level);
          /* every key in plain text says the same: several are one line that opens */
          const secrets = list.filter((f) => f.code === "plain-secret");
          const rows = secrets.length > 1 ? list.filter((f) => f.code !== "plain-secret") : list;
          return list.length > 0 && (
            <section key={level} className="border-b border-line-soft">
              <h3 className={AREA_BAR}>{t(`check.${level}`)} <span className="text-xs font-normal text-muted">{list.length}</span></h3>
              <ul className="p-2">
                {rows.map((f, i) => <FindingRow key={i} finding={f} text={t(`check.${f.code}`, f.params)} />)}
                {rows !== list && (
                  <li>
                    <details className="group">
                      <summary className="flex cursor-pointer list-none gap-2 rounded-md px-2 py-2 text-sm hover:bg-slate-800 [&::-webkit-details-marker]:hidden">
                        <ChevronRight size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-muted transition-transform group-open:rotate-90" />
                        <span className="min-w-0">
                          <span className="font-medium">{t("check.secrets", { count: secrets.length })}</span>
                          <span className="block text-[0.8125rem] leading-snug text-muted">{t("check.secretsHint")}</span>
                        </span>
                      </summary>
                      <ul className="pl-4">{secrets.map((f, i) => <FindingRow key={i} finding={f} text={f.params.key} />)}</ul>
                    </details>
                  </li>
                )}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
