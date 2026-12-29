// What Docker says about homepage's container: its version, and picture folders it does not have or takes from elsewhere.
import React from "react";
import { IMAGE_KINDS, newerThan } from "@hpe/core";
import { store, useT } from "./context";
import { useAuth } from "./auth";
import { messageOf } from "./api";
import type { HomepageStatus } from "./api";
import { volumeLines } from "./image-setup";
import { CopyBox } from "./copy-box";
import { Button } from "./ui";

const CLOSED_KEY = "hpe:folders-closed";
const RELEASE = /^v?\d+\.\d+\.\d+$/;
/** Whether release `a` is newer than `b`. Builds without such a number ("main", "nightly") cannot be compared: false */
export const isNewer = (a: string, b: string): boolean => RELEASE.test(a) && RELEASE.test(b) && newerThan(a, b);

/** The lines homepage needs for the folders it has not mounted, '' = none */
export const missingLines = (folders: HomepageStatus["folders"]): string => {
  const host = (k: (typeof IMAGE_KINDS)[number]) => { const f = folders[k]; return f && !f.mounted ? f.host || `/path/to/homepage/${k}` : ""; };
  return volumeLines({ icons: host("icons"), images: host("images") }, "homepage");
};

/** While homepage does not show uploaded pictures, because their folder is not mounted there or another one is. Once closed it only returns when something changes */
export function FolderHint() {
  const t = useT();
  const { homepage: { folders }, refreshHomepage } = useAuth();
  const [closed, setClosed] = React.useState("");
  React.useEffect(() => { store.load<string>(CLOSED_KEY).then((v) => { if (v) setClosed(v); }); }, []); // before the server answers
  const [busy, setBusy] = React.useState(false);
  const [said, setSaid] = React.useState({ key: "", text: "" }); // about the last check; no longer true once the folders change
  const place = React.useRef<HTMLDivElement>(null); // takes the focus when the button that had it is gone
  const key = JSON.stringify(folders);
  const open = key !== "{}" && key !== closed;
  const lines = missingLines(folders);
  const other = IMAGE_KINDS.flatMap((k) => { const f = folders[k]; return f?.mounted ? [{ k, ...f }] : []; });
  const check = async () => {
    const say = (text: string) => setSaid({ key, text });
    setBusy(true); say("");
    try { say(t((await refreshHomepage()) ? "folders.same" : "folders.noAnswer")); } catch (e) { say(messageOf(e, t)); } finally { setBusy(false); place.current?.focus(); }
  };
  return (
    <div role="status" ref={place} tabIndex={-1} className="outline-none">
      {open && (
        <div className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-2">
          <div className="min-w-0 flex-1 basis-60 text-sm text-fg">
            {lines && <><p>{t("folders.missing")}</p><CopyBox text={lines} /></>}
            {other.map((f) => <p key={f.k} className="[overflow-wrap:anywhere]">{t(`folders.other.${f.k}`, { mounted: f.mounted, host: f.host })}</p>)}
            {said.key === key && said.text && <p className="mt-1 text-[0.8125rem] text-danger [overflow-wrap:anywhere]">{said.text}</p>}
          </div>
          <Button size="sm" disabled={busy} onClick={check}>{t("folders.check")}</Button>
          <Button size="sm" onClick={() => { setClosed(key); store.save(CLOSED_KEY, key); place.current?.focus(); }}>{t("dialog.close")}</Button>
        </div>
      )}
    </div>
  );
}
