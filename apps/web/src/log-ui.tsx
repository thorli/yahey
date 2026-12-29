// Settings → Log: what the server of YAHEY! and homepage itself have logged, and how much YAHEY! logs.
import { useCallback, useEffect, useState } from "react";
import { Copy, RefreshCw } from "lucide-react";
import { getHomepageLog, getLog, setLogLevels, messageOf } from "./api";
import type { LogChoice, LogEntry } from "./api";
import { useCopied } from "./clipboard";
import { useT } from "./context";
import { Button, Field, Pill, Segmented, Select } from "./ui";

/** Technical names, the same as in HPE_LOG_LEVEL and in the log itself: not translated */
const LEVELS = ["error", "warn", "info", "debug"];
const PARTS = ["server", "http", "auth", "publish", "connection", "catalog"];
const TONE: Record<string, "danger" | "warn" | "accent"> = { error: "danger", warn: "warn", info: "accent" };
const REFRESH = 5000;

/** Entries down to a level. A level we do not know (homepage could add one) is always shown. */
export const atLeast = (entries: LogEntry[], level: string) => entries.filter((e) => LEVELS.indexOf(e.level) <= LEVELS.indexOf(level));
/** The lines as they are in the log, oldest first */
export const asText = (entries: LogEntry[]) => entries.map((e) => `[${new Date(e.t).toISOString()}] ${e.level}: ${e.part ? `<${e.part}> ` : ""}${e.msg}`).join("\n");

export function LogPanel() {
  const t = useT();
  const [source, setSource] = useState<"yahey" | "homepage">("yahey");
  return (
    <>
      <div className="mb-4">
        <Segmented label={t("log.source")} value={source} onChange={setSource}
          options={[{ value: "yahey", text: "YAHEY!", title: "YAHEY!" }, { value: "homepage", text: "homepage", title: "homepage" }]} />
      </div>
      {source === "yahey" ? <OwnLog key="yahey" /> : <HomepageLog key="homepage" />}
    </>
  );
}

/** Loads at once, then every few seconds while the page is visible */
function useLog<T>(load: () => Promise<T>) {
  const t = useT();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(() => load().then((d) => { setData(d); setError(""); }, (e) => setError(messageOf(e, t))), [load, t]);
  useEffect(() => {
    void reload();
    const id = setInterval(() => { if (!document.hidden) void reload(); }, REFRESH);
    return () => clearInterval(id);
  }, [reload]);
  return { data, setData, error, reload };
}

function OwnLog() {
  const t = useT();
  const { data, setData, error, reload } = useLog(getLog);
  const [saveError, setSaveError] = useState(""); // apart from `error`, which the next reload clears
  const choose = (choice: LogChoice) => setLogLevels(choice).then((r) => { setData((d) => d && { ...d, ...r }); setSaveError(""); }, (e) => setSaveError(messageOf(e, t)));
  if (!data) return <State error={error} />;
  const { base, choice } = data;
  return (
    <>
      <Field label={t("log.level")} hint={t("log.levelHint")} className="mb-3">
        {(p) => (
          <Select {...p} value={choice.level ?? ""} onChange={(e) => choose({ ...choice, level: e.target.value || undefined })}>
            <option value="">{t("log.levelBase", { level: base })}</option>
            {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
          </Select>
        )}
      </Field>
      {saveError && <p role="alert" className="mb-3 text-sm text-danger">{t("log.saveError", { message: saveError })}</p>}
      <PartLevels parts={choice.parts ?? {}} onChange={(parts) => void choose({ ...choice, parts })} />
      <Entries entries={data.entries} parts error={error} reload={reload} empty={t("log.empty")} />
    </>
  );
}

function PartLevels({ parts, onChange }: { parts: Record<string, string>; onChange: (parts: Record<string, string>) => void }) {
  const t = useT();
  const [open] = useState(Object.keys(parts).length > 0); // only at the start: afterwards the user opens and closes it
  return (
    <details className="mb-5" open={open}>
      <summary className="cursor-pointer text-sm text-muted hover:text-fg">{t("log.perPart")}</summary>
      <div className="mt-3 grid grid-cols-1 items-end gap-x-3 sm:grid-cols-2">
        {PARTS.map((part) => (
          <Field key={part} label={t(`log.part.${part}`)}>
            {(p) => (
              <Select {...p} value={parts[part] ?? ""} onChange={(e) => {
                const { [part]: _old, ...rest } = parts;
                onChange(e.target.value ? { ...rest, [part]: e.target.value } : rest);
              }}>
                <option value="">{t("log.levelSame")}</option>
                {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
              </Select>
            )}
          </Field>
        ))}
      </div>
    </details>
  );
}

function HomepageLog() {
  const t = useT();
  const { data, error, reload } = useLog(getHomepageLog);
  if (!data) return <State error={error} />;
  if (!data.entries) return <p className="text-sm leading-relaxed text-muted">{t("log.homepageMissing")}</p>;
  return (
    <>
      <p className="mb-4 text-sm leading-relaxed text-muted">{t("log.homepageHint")}</p>
      <Entries entries={data.entries} error={error} reload={reload} empty={t("log.empty")} />
    </>
  );
}

function State({ error }: { error: string }) {
  const t = useT();
  return error ? <p role="alert" className="text-sm text-danger">{t("log.error", { message: error })}</p> : <p className="text-sm text-muted">{t("log.loading")}</p>;
}

function Entries({ entries, parts = false, error, reload, empty }: { entries: LogEntry[]; parts?: boolean; error: string; reload: () => Promise<void>; empty: string }) {
  const t = useT();
  const [part, setPart] = useState("");
  const [level, setLevel] = useState("debug");
  const { copied, copy } = useCopied();
  const shown = atLeast(entries, level).filter((e) => !part || e.part === part);
  /* keys that stay with their entry: otherwise a new line on top would undo a text selection */
  const seen = new Map<string, number>();
  const rows = shown.map((e) => { const k = `${e.t} ${e.part} ${e.msg}`; const n = (seen.get(k) ?? 0) + 1; seen.set(k, n); return { ...e, key: `${k} ${n}` }; }).reverse();
  return (
    <section aria-label={t("log.entries")}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {parts && (
          <Select aria-label={t("log.showPart")} className="!w-auto" value={part} onChange={(e) => setPart(e.target.value)}>
            <option value="">{t("log.allParts")}</option>
            {PARTS.map((x) => <option key={x} value={x}>{t(`log.part.${x}`)}</option>)}
          </Select>
        )}
        <Select aria-label={t("log.showLevel")} className="!w-auto" value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="debug">{t("log.allLevels")}</option>
          {["info", "warn", "error"].map((l) => <option key={l} value={l}>{t("log.fromLevel", { level: l })}</option>)}
        </Select>
        <Button size="sm" onClick={() => void reload()}><RefreshCw size={14} aria-hidden="true" />{t("log.refresh")}</Button>
        <Button size="sm" disabled={!shown.length} onClick={() => copy(asText(shown))}><Copy size={14} aria-hidden="true" />{t(copied ? "log.copied" : "log.copy")}</Button>
      </div>
      <p className="mb-3 text-xs text-muted">{t("log.copyHint")}</p>
      {error && <State error={error} />}
      {!rows.length && <p className="text-sm text-muted">{entries.length ? t("log.noMatch") : empty}</p>}
      <ul className="divide-y divide-line-soft rounded-lg border border-line-soft bg-sunken empty:hidden">
        {rows.map((e) => (
          <li key={e.key} className="px-3 py-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <time dateTime={new Date(e.t).toISOString()}>{new Date(e.t).toLocaleString(undefined, { dateStyle: "short", timeStyle: "medium" })}</time>
              <Pill tone={TONE[e.level]}>{e.level}</Pill>
              {e.part && <span className="font-mono">{e.part}</span>}
            </div>
            <p className="mt-1 whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-fg [overflow-wrap:anywhere]">{e.msg}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
