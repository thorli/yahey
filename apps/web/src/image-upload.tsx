// Upload pictures into homepage's own folders, shared by the icon picker and the background setting.
import { useCallback, useEffect, useRef, useState } from "react";
import { ImageIcon, Trash2, Upload } from "lucide-react";
import { IMAGE_KINDS } from "@hpe/core";
import type { ImageKind } from "@hpe/core";
import { ApiError, api, messageOf } from "./api";
import { useAuth } from "./auth";
import { useEditor, useT } from "./context";
import { fileNameFor, imageChanged, imageUses, sameType } from "./local-image";
import { ServiceIcon } from "./preview";
import { Button, useConfirm } from "./ui";

/** Paths of the pictures in the folder as homepage serves them (/icons/a.png); `reload` after an upload. After an error the last known list stays */
export function useOwnImages(kind: ImageKind): { files: string[]; error: unknown; reload: () => void } {
  const dir = useAuth().imageDirs[kind];
  const [files, setFiles] = useState<string[]>([]);
  const [error, setError] = useState<unknown>(null);
  const reload = useCallback(() => {
    setError(null);
    if (!dir) return setFiles([]);
    api<{ files: string[] }>(`/api/images/${kind}`).then((r) => setFiles(r.files.map((f) => `/${kind}/${f}`)), setError);
  }, [kind, dir]);
  useEffect(() => { setFiles([]); reload(); }, [reload]); // another folder: its old list is no longer true
  return { files, error, reload };
}

/** Says why the pictures are missing, so that an unreachable folder does not look empty */
export function ImagesError({ own }: { own: ReturnType<typeof useOwnImages> }) {
  const t = useT();
  return own.error ? <p role="alert" className="my-2 text-sm text-danger [overflow-wrap:anywhere]">{t("image.loadError", { message: messageOf(own.error, t) })}</p> : null;
}

/** Button that uploads one picture and hands on its path. Asks before it replaces a file. With `replace` the picture takes the place of that file. */
export function UploadButton({ kind, onDone, replace }: { kind: ImageKind; onDone: (path: string) => void; replace?: string }) {
  const t = useT();
  const ask = useConfirm();
  const { refreshImages, setRestartNeeded } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const upload = async (file: File) => {
    const name = replace ?? fileNameFor(file.name);
    if (!name) return setError(t("image.badType"));
    if (!sameType(name, file.name)) return setError(t("image.sameType", { name }));
    if (file.size > 10 * 1024 * 1024) return setError(t("image.tooLarge"));
    const url = `/api/images/${kind}/${encodeURIComponent(name)}`;
    const put = (query = "") => api<{ url: string }>(url + query, { method: "PUT", body: file });
    setBusy(true); setError("");
    try {
      const r = await put().then((x) => { setRestartNeeded(true); return x; }, async (e) => {
        if (!(e instanceof ApiError && e.code === "image-exists")) throw e;
        const ok = await ask({ title: t("confirm.title"), message: t("image.overwrite", { name }), confirmLabel: t("image.replace"), cancelLabel: t("confirm.cancel") });
        if (!ok) return null;
        const done = await put("?overwrite=1");
        await fetch(url, { cache: "reload" }).catch(() => {}); // otherwise the old picture comes back when the page is reloaded soon
        imageChanged(`/${kind}/${name}`); refreshImages();
        return done;
      });
      if (r) onDone(r.url);
    } catch (e) {
      setError(t("image.error", { message: messageOf(e, t) }));
    } finally { setBusy(false); }
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button size="sm" disabled={busy} onClick={() => input.current?.click()}>{!replace && <Upload size={14} aria-hidden="true" />}{t(busy ? "image.uploading" : replace ? "image.replaceWith" : "image.upload")}</Button>
      <input ref={input} type="file" hidden accept=".png,.jpg,.jpeg,.webp,.gif,.svg,.ico" aria-label={t(replace ? "image.replaceWith" : "image.upload")}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
      {error && <span role="alert" className="text-sm text-danger">{error}</span>}
    </span>
  );
}

/** The pictures of a folder with what uses them, to replace and delete */
export function ImageList({ kind, own }: { kind: ImageKind; own: ReturnType<typeof useOwnImages> }) {
  const t = useT();
  const ask = useConfirm();
  const { cfg } = useEditor();
  const { refreshImages } = useAuth();
  const box = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");

  const remove = async (path: string, name: string, usedBy: string) => {
    const message = `${t("image.deleteAsk", { name })}${usedBy ? ` ${usedBy} ${t("image.deleteUsed")}` : ""}`;
    if (!(await ask({ title: t("confirm.title"), message, confirmLabel: t("confirm.delete"), cancelLabel: t("confirm.cancel") }))) return;
    setError("");
    try {
      await api(`/api/images/${kind}/${encodeURIComponent(name)}`, { method: "DELETE" });
      imageChanged(path); refreshImages();
    } catch (e) { setError(t("image.deleteError", { message: messageOf(e, t) })); }
    own.reload();
    box.current?.focus(); // the button of the deleted picture is gone
  };

  return (
    <div ref={box} tabIndex={-1} role="group" aria-label={t(`image.kind.${kind}`)} className="mt-2 outline-none">
      {error && <p role="alert" className="mb-2 text-sm text-danger">{error}</p>}
      <ImagesError own={own} />
      {!own.error && !own.files.length && <p className="text-sm text-muted">{t("image.none")}</p>}
      <ul className="space-y-2">
        {own.files.map((path) => {
          const name = path.slice(path.lastIndexOf("/") + 1);
          const { names, live } = imageUses(cfg, path);
          const usedBy = names.length ? t("image.usedBy", { names: names.join(", ") }) : live ? t("image.usedLive") : "";
          return (
            <li key={path} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-line-soft bg-sunken p-2">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden">
                <ServiceIcon icon={path} size={36} iconStyle="theme" fallback={<ImageIcon size={18} className="text-faint" aria-hidden="true" />} />
              </span>
              <span className="min-w-[8rem] flex-1">
                <span className="block break-all font-mono text-sm text-fg">{name}</span>
                <span className="block text-xs text-muted">{usedBy || t("image.unused")}</span>
              </span>
              <span role="group" aria-label={name} className="flex flex-wrap items-center gap-2">
                <UploadButton kind={kind} replace={name} onDone={own.reload} />
                <Button size="sm" variant="danger" onClick={() => remove(path, name, usedBy)}><Trash2 size={14} aria-hidden="true" />{t("confirm.delete")}</Button>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Settings → Own pictures: both folders in one place */
export function ImagesPanel() {
  return <>{IMAGE_KINDS.map((k) => <ImageFolder key={k} kind={k} />)}</>;
}
function ImageFolder({ kind }: { kind: ImageKind }) {
  const t = useT();
  const { imageDirs } = useAuth();
  const own = useOwnImages(kind);
  return (
    <section className="mb-6">
      <h3 className="mb-2 text-sm font-semibold text-fg">{t(`image.kind.${kind}`)}</h3>
      {imageDirs[kind] ? <><UploadButton kind={kind} onDone={own.reload} /><ImageList kind={kind} own={own} /></> : <p className="text-sm text-muted">{t("image.off")}</p>}
    </section>
  );
}
