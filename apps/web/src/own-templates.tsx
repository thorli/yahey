// The user's own design templates: list on the server, and the dialog for their name.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { SyntheticEvent } from "react";
import { lookOf } from '@hpe/core';
import type { Config, OwnTemplate, SavedLook } from '@hpe/core';
import { ApiError, api, messageOf } from './api';
import { useEditor, useT } from './context';
import type { TFunc } from './context';
import { Hint } from './forms-ui';
import { Button, Dialog, Field, Switch, TextInput } from './ui';

const URL = "/api/templates";

export function useOwnTemplates({ enabled, t }: { enabled: boolean; t: TFunc }) {
  const [list, setList] = useState<OwnTemplate[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const reason = (e: unknown) => (e instanceof ApiError && ["template-name", "template-limit", "not-found"].includes(e.code) ? t(`own.err.${e.code}`) : messageOf(e, t));
  const refresh = useCallback(async () => {
    setNotice("");
    try { setList((await api<{ templates: OwnTemplate[] }>(URL)).templates); setError(""); }
    catch (e) { setError(t("own.loadError", { reason: messageOf(e, t) })); }
  }, [t]);
  useEffect(() => { if (enabled) refresh(); }, [enabled]);

  /** Error text, "" once it is done */
  const run = async (send: () => Promise<unknown>, done: string): Promise<string> => {
    setNotice(""); setError("");
    try { await send(); } catch (e) {
      if (e instanceof ApiError && e.code === "not-found") await refresh(); // deleted in another window
      return reason(e);
    }
    await refresh();
    setNotice(done);
    return "";
  };
  return {
    enabled, list, error, notice, setError, refresh,
    create: (name: string, look: SavedLook) => run(() => api(URL, { method: "POST", body: { name, look } }), t("own.saved", { name })),
    update: (id: string, patch: { name?: string; look?: SavedLook }, done: string) => run(() => api(`${URL}/${id}`, { method: "PUT", body: patch }), done),
    remove: (id: string, done: string) => run(() => api(`${URL}/${id}`, { method: "DELETE" }), done),
  };
}

/** Whether one of the templates holds exactly the present look */
export const isSaved = (cfg: Config, list: OwnTemplate[]): boolean => {
  const now = lookOf(cfg, true);
  const same = (a: object, b: object) => Object.entries(a).every(([k, v]) => (b as Record<string, unknown>)[k] === v);
  return list.some(({ look }) => look.customCss === now.customCss && same(now.settings, look.settings) && same(now.background, look.background));
};

/** Last part of the address of a picture, "" for one inside the address itself */
export const imageName = (image: string): string => (image.startsWith("data:") ? "" : image.split(/[?#]/)[0].split("/").filter(Boolean).pop() ?? "");

/** Asks for the name: of a new template with the present look, or of `rename` */
export function TemplateNameDialog({ open, rename, onClose }: { open: boolean; rename?: OwnTemplate; onClose: () => void }) {
  const t = useT();
  const { cfg, own, trial } = useEditor();
  const [name, setName] = useState("");
  const [withCss, setWithCss] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setName(rename?.name ?? ""); setWithCss(true); setError(""); } }, [open]);
  const hasCss = useMemo(() => !!cfg.customCss.trim(), [cfg.customCss]);

  const submit = async (e?: SyntheticEvent) => {
    e?.preventDefault();
    if (busy) return;
    if (!name.trim()) { setError(t("own.nameMissing")); return; }
    setBusy(true);
    const failed = rename
      ? await own.update(rename.id, { name: name.trim() }, t("own.renamed", { name: name.trim() }))
      : await own.create(name.trim(), lookOf(cfg, withCss || !hasCss));
    setBusy(false);
    if (failed) setError(failed); else onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} size="sm" title={t(rename ? "own.rename" : "own.saveTitle")} description={rename ? undefined : t("own.saveHint")}
      footer={<><Button onClick={onClose}>{t("confirm.cancel")}</Button><Button variant="primary" disabled={busy} onClick={submit}>{t(rename ? "own.rename" : "own.save")}</Button></>}>
      <form onSubmit={submit} noValidate>
        <Field label={t("own.name")} error={error}>{(p) => <TextInput {...p} autoFocus invalid={!!error} value={name} maxLength={60} onChange={(e) => { setName(e.target.value); setError(""); }} />}</Field>
        {!rename && hasCss && <Switch checked={withCss} onCheckedChange={setWithCss} label={t("own.withCss")} hint={t("own.withCssHint")} />}
        {!rename && <Hint>{t("own.notIncluded")}</Hint>}
        {!rename && trial && <Hint className="mt-2">{t("own.notTrial")}</Hint>}
      </form>
    </Dialog>
  );
}
