// Icon picker: dialog with source chips, the current icon, search and tiles.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ImageIcon, RotateCcw, Search } from "lucide-react";
import { ICON_SOURCES, iconQueryInput, isIconAddress, parseIconName, sanitizeIconQuery, searchIcons } from "@hpe/core";
import type { IconEntry, IconSource, IconSourceId } from "@hpe/core";
import { useEditor, useT } from "./context";
import { useAuth } from "./auth";
import { ImageList, ImagesError, UploadButton, useOwnImages } from "./image-upload";
import { localImageUrl } from "./local-image";
import type { ImageDirs } from "./local-image";
import { ServiceIcon, resolveIcon } from "./preview";
import { Input } from "./forms-ui";
import { Button, Dialog, TextInput, cx } from "./ui";

/* ------------------------------------------------------------ Index laden */

/** Each source is loaded once and then served from memory. Failed attempts may be retried. */
const cache = new Map<IconSourceId, Promise<IconEntry[]>>();
function loadSource(src: IconSource): Promise<IconEntry[]> {
  let p = cache.get(src.id);
  if (!p) {
    p = fetch(src.indexUrl)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((json) => src.parse(json));
    p.catch(() => cache.delete(src.id));
    cache.set(src.id, p);
  }
  return p;
}

type Status = { state: "loading" } | { state: "ok"; entries: IconEntry[] } | { state: "error"; message: string };

const PAGE = 96;

/* ----------------------------------------------------------------- Dialog */

interface PickRequest { name: string; value: string; onPick: (value: string) => void; favicon?: boolean }

/** Sources with finished pictures. mdi and si are plain shapes that homepage colours, which a browser tab does not do. */
const FAVICON_SOURCES = ICON_SOURCES.filter((s) => s.id === "png" || s.id === "sh");

/** homepage does not look up names for the favicon, so the address is written. iPhones take no SVG. */
export const faviconEntries = (entries: IconEntry[], dirs: ImageDirs): IconEntry[] =>
  entries.filter((e) => !e.value.endsWith(".svg")).map((e) => ({ ...e, value: resolveIcon(e.value, dirs)?.url ?? "" }));

/** The favicon in a light and a dark browser tab and on the home screen of an iPhone, which puts black behind it */
function FaviconPreview({ icon }: { icon: string }) {
  const t = useT();
  const title = useEditor().cfg.settings.title || "Homepage";
  const picture = (size: number) => <ServiceIcon icon={icon} size={size} fallback={<ImageIcon size={size * 0.75} aria-hidden="true" />} />;
  return (
    <section className="mt-4 rounded-lg border border-line-soft bg-sunken p-3" aria-label={t("favicon.preview")}>
      <h3 className="mb-2 text-sm font-medium text-fg">{t("favicon.preview")}</h3>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        {[{ background: "#ffffff", color: "#222222" }, { background: "#35363a", color: "#eeeeee" }].map((tab) => (
          <span key={tab.color} className="flex h-8 w-44 items-center gap-2 rounded-lg border border-line-soft px-2.5" style={tab}>{picture(16)}<span className="truncate">{title}</span></span>
        ))}
        <span className="flex h-12 w-12 items-center justify-center rounded-xl" style={{ background: "#000000", color: "#eeeeee" }} title="iPhone">{picture(40)}</span>
      </div>
    </section>
  );
}

function IconPickerDialog({ req, onClose }: { req: PickRequest; onClose: () => void }) {
  const t = useT();
  const { favicon } = req;
  const sources = favicon ? FAVICON_SOURCES : ICON_SOURCES;
  const current = favicon ? null : parseIconName(req.value);
  /** null until something is typed: until then the field shows the suggestion */
  const [typed, setTyped] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<Record<string, boolean>>(() => Object.fromEntries(ICON_SOURCES.map((s) => [s.id, true])));
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [shown, setShown] = useState(PAGE);
  const { mode, imageDirs } = useAuth();
  const own = useOwnImages("icons");
  /** a favicon is taken over with a button, so that the preview can show it first */
  const [chosen, setChosen] = useState(req.value);
  const [manage, setManage] = useState(false);

  const start = useCallback((src: IconSource) => {
    setStatus((s) => ({ ...s, [src.id]: { state: "loading" } }));
    loadSource(src).then(
      (entries) => setStatus((s) => ({ ...s, [src.id]: { state: "ok", entries } })),
      (e) => setStatus((s) => ({ ...s, [src.id]: { state: "error", message: String(e?.message || e) } })),
    );
  }, []);
  useEffect(() => { sources.forEach(start); }, [sources, start]);

  /** The current icon, or the name of the entry if it has none; only once it finds something, because "Security & Smart Home" never does */
  const wanted = favicon ? "" : req.value ? current?.key ?? "" : sanitizeIconQuery(req.name);
  const suggestion = useMemo(() => sources.some((s) => {
    const st = status[s.id];
    return st?.state === "ok" && searchIcons(st.entries, wanted, 1).total > 0;
  }) ? wanted : "", [sources, status, wanted]);
  const query = typed ?? suggestion;
  useEffect(() => { setShown(PAGE); }, [query, enabled]);
  /* typing replaces the suggestion */
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { if (suggestion && typed === null && document.activeElement === field.current) field.current?.select(); }, [suggestion, typed]);

  const entries = useMemo(() => sources.flatMap((s) => {
    const st = status[s.id];
    if (!enabled[s.id] || st?.state !== "ok") return [];
    return favicon ? faviconEntries(st.entries, imageDirs) : st.entries;
  }), [status, enabled, sources, favicon, imageDirs]);
  const anyEnabled = sources.some((s) => enabled[s.id]);
  const loading = sources.some((s) => enabled[s.id] && (!status[s.id] || status[s.id].state === "loading"));
  const address = isIconAddress(query);
  const result = useMemo(() => searchIcons(entries, address ? "" : query, shown), [entries, query, shown, address]);
  const label = (id: IconSourceId) => ICON_SOURCES.find((s) => s.id === id)!.label;

  const take = (value: string) => { req.onPick(value); onClose(); };
  const pick = favicon ? setChosen : take;
  const isCurrent = (e: IconEntry) => (favicon ? e.value === chosen : e.source === current?.source && e.key === current.key);
  /** Enter takes the first hit, but never replaces an icon before something was typed */
  const first = typed === null && req.value ? undefined : address ? query : result.items[0]?.value;
  const search = (text: string) => { setTyped(text); if (favicon && isIconAddress(text)) setChosen(text); };

  const remove = req.value && <Button variant="danger" onClick={() => take("")}>{t("icon.clear")}</Button>;
  const chips = (
    <div className="flex flex-wrap gap-2" role="group" aria-label={t("icon.sources")}>
      {sources.map((s) => {
        const st = status[s.id];
        const on = !!enabled[s.id];
        return (
          <span key={s.id} className="inline-flex items-center">
            <button type="button" aria-pressed={on} onClick={() => setEnabled((e) => ({ ...e, [s.id]: !e[s.id] }))}
              className={cx("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors",
                on ? "border-accent bg-accent/15 text-accent" : "border-line text-muted hover:text-fg")}>
              {s.label}
              <span className="text-xs opacity-80">
                {!st || st.state === "loading" ? t("icon.loading") : st.state === "ok" ? st.entries.length : "!"}
              </span>
            </button>
            {st && st.state === "error" && (
              <button type="button" onClick={() => start(s)} className="ml-1 inline-flex h-8 items-center gap-1 text-xs text-danger hover:underline">
                <RotateCcw size={12} />{t("icon.retry")}
              </button>
            )}
          </span>
        );
      })}
    </div>
  );

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t(favicon ? "favicon.title" : req.value ? "icon.change" : "icon.title")} size="lg"
      footer={<>
        {favicon && remove && <span className="mr-auto">{remove}</span>}
        <Button onClick={onClose}>{t("confirm.cancel")}</Button>
        {favicon && <Button variant="primary" disabled={chosen === req.value} onClick={() => take(chosen)}>{t("edit.apply")}</Button>}
      </>}>
      {favicon && <div className="mb-3">{chips}</div>}

      {!favicon && req.value && (
        <section className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-line-soft bg-sunken p-3" aria-label={t("icon.current")}>
          <span className="flex h-12 w-12 shrink-0 items-center justify-center text-fg">
            <ServiceIcon icon={req.value} size={44} iconStyle="theme" fallback={<ImageIcon size={24} className="text-faint" aria-hidden="true" />} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-muted">{t("icon.current")}</span>
            <span className="block break-all font-mono text-sm text-fg">{req.value}</span>
            {current && <span className="block text-xs text-muted">{label(current.source)}</span>}
          </span>
          {remove}
        </section>
      )}

      <label className="mb-1 block text-sm font-medium text-fg" htmlFor="icon-search">{t(!favicon && req.value ? "icon.searchOther" : "icon.search")}</label>
      <TextInput ref={field} id="icon-search" mono autoFocus autoComplete="off" spellCheck={false} value={query}
        onChange={(e) => search(iconQueryInput(e.target.value))}
        onKeyDown={(e) => { if (e.key === "Enter" && first) { e.preventDefault(); pick(first); } }}
        aria-describedby="icon-search-hint" />
      <p id="icon-search-hint" className="mt-1 text-xs text-muted">{t(favicon ? "favicon.searchHint" : "icon.searchHint")}</p>
      {!favicon && <div className="mt-3">{chips}</div>}

      {Object.values(status).some((s) => s.state === "error") && (
        <p role="alert" className="mt-3 rounded-md border border-danger/50 px-3 py-2 text-sm text-danger">
          {t("icon.error", { sources: ICON_SOURCES.filter((s) => status[s.id]?.state === "error").map((s) => s.label).join(", ") })}
        </p>
      )}

      {mode === "server" && (
        <section className="mt-4" aria-labelledby="icon-own">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 id="icon-own" className="text-sm font-medium text-fg">{t("icon.own")}</h3>
            {imageDirs.icons
              ? (
                <>
                  <UploadButton kind="icons" onDone={(path) => { own.reload(); search(path); }} />
                  <Button size="sm" aria-expanded={manage} onClick={() => setManage(!manage)}>{t(manage ? "select.done" : "image.manage")}</Button>
                </>
              )
              : <p className="text-xs text-muted">{t("image.off")}</p>}
          </div>
          {!manage && <ImagesError own={own} />}
          {manage ? <div className="max-h-72 overflow-y-auto"><ImageList kind="icons" own={own} /></div> : !!own.files.length && (
            <ul className="mt-2 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
              {own.files.map((path) => (
                <li key={path}>
                  <button type="button" onClick={() => pick(path)} title={path} aria-label={path} aria-current={path === chosen ? "true" : undefined}
                    className={cx("flex h-11 w-11 items-center justify-center rounded-lg border bg-sunken transition-colors hover:border-accent", path === chosen ? "border-accent ring-2 ring-accent/40" : "border-line-soft")}>
                    <ServiceIcon icon={path} size={30} iconStyle="theme" fallback={<ImageIcon size={18} className="text-faint" aria-hidden="true" />} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {favicon && <>
        <FaviconPreview icon={isIconAddress(chosen) ? chosen : ""} />
        <p className="mt-2 text-xs text-muted">{t("favicon.make")}{" "}
          {["https://realfavicongenerator.net/", "https://favicon.io/"].map((url) => <a key={url} href={url} target="_blank" rel="noreferrer" className="mr-2 text-accent hover:underline">{new URL(url).host}</a>)}
        </p>
      </>}

      <div className="mt-4 min-h-[8rem]" aria-live="polite">
        {address ? (
          <div className="flex items-center gap-3 rounded-lg border border-line-soft bg-sunken p-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center text-fg">
              <ServiceIcon icon={query} size={36} iconStyle="theme" fallback={<ImageIcon size={20} className="text-faint" aria-hidden="true" />} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block break-all font-mono text-sm text-fg">{query}</span>
              {query.startsWith("/") && <span className="mt-1 block text-xs text-muted">{t(localImageUrl(query, imageDirs) ? "image.restart" : "icon.localHint")}</span>}
            </span>
            {!favicon && <Button variant="primary" onClick={() => pick(query)}>{t("icon.useAddress")}</Button>}
          </div>
        )
          : !anyEnabled ? <p className="text-sm text-muted">{t("icon.noSource")}</p>
          : !query ? <p className="text-sm text-muted">{t(loading && wanted && typed === null ? "icon.loading" : "icon.typeToSearch")}</p>
          : !result.items.length ? <p className="text-sm text-muted">{loading ? t("icon.loading") : t("icon.noResults")}</p>
          : (
            <>
              <p className="mb-2 text-xs text-muted">{typed === null && req.value && `${t("icon.similar")} · `}{t("icon.count", { shown: result.items.length, total: result.total })}</p>
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">
                {result.items.map((e) => (
                  <li key={`${e.source}-${e.key}`}>
                    <button type="button" onClick={() => pick(e.value)} title={`${e.value} (${label(e.source)})`} aria-label={`${e.key} (${label(e.source)})`}
                      aria-current={isCurrent(e) ? "true" : undefined}
                      className={cx("flex h-full w-full flex-col items-center gap-1.5 rounded-lg border bg-sunken px-2 py-3 text-center transition-colors hover:border-accent",
                        isCurrent(e) ? "border-accent ring-2 ring-accent/40" : "border-line-soft")}>
                      <span className="flex h-10 w-10 items-center justify-center text-fg">
                        <ServiceIcon icon={e.value} name={e.key} size={36} iconStyle="theme" />
                      </span>
                      <span className="w-full truncate text-xs text-fg">{e.key}</span>
                      <span className="text-[0.8125rem] leading-none text-muted">{!favicon && isCurrent(e) ? t("icon.current") : label(e.source)}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {result.total > result.items.length && (
                <div className="mt-3 text-center"><Button size="sm" onClick={() => setShown((n) => n + PAGE)}>{t("icon.more")}</Button></div>
              )}
            </>
          )}
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------ Bereitstellung */

const Ctx = createContext<(req: PickRequest) => void>(() => {});
const useIconPicker = () => useContext(Ctx);

export function IconPickerProvider({ children }: { children: React.ReactNode }) {
  const [req, setReq] = useState<PickRequest | null>(null);
  return (
    <Ctx.Provider value={setReq}>
      {children}
      {req && <IconPickerDialog req={req} onClose={() => setReq(null)} />}
    </Ctx.Provider>
  );
}

/** Description of an icon field; with a server also that the picker takes own icons */
export function useIconHint(): (key: string) => string {
  const t = useT();
  const { mode } = useAuth();
  return (key) => (mode === "server" ? `${t(key)} ${t("icon.ownHint")}` : t(key));
}

/** Icon field of the forms: preview and magnifier open the picker; clicking into the field only types (arrow down or Ctrl+Space open it too). */
export function IconField({ name, value, onChange, iconStyle = "gradient", placeholder, favicon }: {
  name: string; value: string; onChange: (v: string) => void; iconStyle?: string; placeholder?: string; favicon?: boolean;
}) {
  const t = useT();
  const pick = useIconPicker();
  const open = () => pick({ name, value, onPick: onChange, favicon });
  const label = t(favicon ? "favicon.title" : "icon.pick");
  const none = <ImageIcon size={16} className="text-faint" aria-hidden="true" />;
  return (
    <div className="flex items-center gap-2">
      {/* the text field comes first in the markup: the label of a form field belongs to the first control in it */}
      <div className="relative min-w-0 flex-1">
        <Input value={value} placeholder={placeholder} className="pr-10"
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
          onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === "ArrowDown" || (e.ctrlKey && e.key === " ")) { e.preventDefault(); open(); } }} />
        <button type="button" onClick={open} aria-label={label} title={label}
          className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted transition-colors hover:bg-sunken hover:text-accent">
          <Search size={16} aria-hidden="true" />
        </button>
      </div>
      <button type="button" onClick={open} aria-label={label} title={label}
        className="order-first flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-sunken text-fg-2 transition-colors hover:border-accent">
        {(favicon ? isIconAddress(value) : value) ? <ServiceIcon icon={value} name={name} size={22} iconStyle={iconStyle} fallback={none} /> : none}
      </button>
    </div>
  );
}
