// Basic setup: where the files are (local or SSH), the folders, link and restart button. Step by step the first time, later as a menu.
import { IMAGE_KINDS, imageDirsFor, placeOf } from "@hpe/core";
import type { ImageKind } from "@hpe/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronRight, CornerLeftUp, ExternalLink, Folder, FolderOpen, FolderPlus, FolderSearch, House, Plug, Server, X } from "lucide-react";
import {
  ApiError, browseFolders, createImageDirs, ensureKeypair, fetchHostKey, messageOf, saveSettings, testConnection,
} from "./api";
import type { Connection, DirEntry, HostKeyPin, Settings, TestResult } from "./api";
import { t } from "./static-t";
import { CopyBox } from "./copy-box";
import { linesFor, ownerCommand, proxyCompose, volumeLines, withoutCreated } from "./image-setup";
import type { ImageDirs } from "./local-image";
import { BrandTitle, Button, Dialog, Field, TextInput, cx } from "./ui";

const STEPS = ["connection", "folders", "homepage"] as const;
type SetupStep = (typeof STEPS)[number];
const STEP_ICONS = { connection: Plug, folders: Folder, homepage: House };
const WHY_PROXY = "https://github.com/thorli/yahey#why-the-docker-proxy";

/* ---------------------------------------------------------- Folder picker */

/** "/opt/homepage" or "C:\\data\\x" as clickable parts: the root first, then one entry per folder. */
export function pathCrumbs(path: string): { label: string; path: string }[] {
  const root = /^([A-Za-z]:)?[\\/]/.exec(path)?.[0] ?? "";
  const sep = root.endsWith("\\") ? "\\" : "/";
  const out = root ? [{ label: root, path: root }] : [];
  let acc = root;
  for (const part of path.slice(root.length).split(/[\\/]/).filter(Boolean)) {
    acc += (acc === root ? "" : sep) + part;
    out.push({ label: part, path: acc });
  }
  return out;
}

function FolderPicker({ open, onClose, connection, onPick, startPath }: {
  open: boolean; onClose: () => void; connection: Connection; onPick: (path: string) => void; startPath: string;
}) {
  const [path, setPath] = useState("");
  const [entries, setEntries] = useState<DirEntry[]>([]);
  const [hostPath, setHostPath] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (p: string) => {
    setBusy(true); setError("");
    try {
      const r = await browseFolders(connection, p);
      setEntries(r.entries); setPath(p); setHostPath(r.hostPath ?? "");
    } catch (e) { setError(t("wizard.browse.error", { message: messageOf(e, t) })); }
    finally { setBusy(false); }
  }, [connection]);

  useEffect(() => { if (open) void load(startPath.startsWith("/") || /^[A-Za-z]:[\\/]/.test(startPath) ? startPath : ""); }, [open]);

  const crumbs = pathCrumbs(path);
  const parent = crumbs.at(-2)?.path ?? ""; // "" lists the roots (drives on Windows)

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} title={t("wizard.browse.title")} size="md"
      footer={<><Button onClick={onClose}>{t("confirm.cancel")}</Button>
        <Button variant="primary" disabled={!path} onClick={() => { onPick(path); onClose(); }}>{t("wizard.browse.choose")}</Button></>}>
      <p id="browse-current" className="mb-1.5 text-xs text-muted">{t("wizard.browse.current")}</p>
      <nav aria-labelledby="browse-current" className={cx(hostPath ? "mb-1.5" : "mb-3", "flex flex-wrap items-center gap-x-1 break-all rounded-md bg-sunken px-3 py-2 font-mono text-sm text-fg")}>
        <FolderOpen size={16} className="mr-1 shrink-0 text-accent" />
        {!crumbs.length && "/"}
        {crumbs.map((c, i) => (
          <span key={c.path} className="flex items-center gap-x-1">
            {i > 1 && <span className="text-muted">{c.path.includes("\\") ? "\\" : "/"}</span>}
            {i < crumbs.length - 1
              ? <button type="button" onClick={() => void load(c.path)} className="text-accent hover:underline">{c.label}</button>
              : <span aria-current="location" className="font-semibold">{c.label}</span>}
          </span>
        ))}
      </nav>
      {hostPath && (
        <p className="mb-3 text-xs leading-snug text-muted">
          {t("wizard.browse.host")} <span className="break-all font-mono text-fg-2">{hostPath}</span><br />{t("wizard.browse.hostHint")}
        </p>
      )}
      {error && <p role="alert" className="mb-3 rounded-md border border-danger/50 px-3 py-2 text-sm text-danger">{error}</p>}
      <ul className="max-h-[50vh] overflow-auto rounded-md border border-line-soft" aria-busy={busy}>
        {path && (
          <li><button type="button" onClick={() => void load(parent)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-muted hover:bg-sunken">
            <CornerLeftUp size={16} />.. <span className="text-xs">{t("wizard.browse.up")}{parent && <>: <span className="font-mono">{parent}</span></>}</span></button></li>
        )}
        {entries.map((e) => (
          <li key={e.path}>
            <button type="button" onClick={() => void load(e.path)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-sunken">
              <Folder size={16} className="shrink-0 text-accent" />
              <span className="min-w-0 flex-1 truncate">{e.name}</span>
              {e.looksLikeConfig && <span className="shrink-0 rounded-full border border-success/50 px-2 text-xs text-success">{t("wizard.browse.hasConfig")}</span>}
              <ChevronRight size={14} className="shrink-0 text-muted" />
            </button>
          </li>
        ))}
        {!entries.length && !busy && !error && <li className="px-3 py-3 text-sm text-muted">{t("wizard.browse.empty")}</li>}
      </ul>
    </Dialog>
  );
}

/* ----------------------------------------------------------- Basic setup */

export function Wizard({ settings: initial, editing, onClose }: {
  settings: Settings; editing: boolean; onClose: () => void;
}) {
  const [settings, setSettings] = useState(initial); // as saved on the server
  const cur = settings.connection;
  const [step, setStep] = useState<SetupStep>("connection");
  const [type, setType] = useState<"local" | "ssh">(cur?.type === "ssh" || (!settings.env.localAvailable) ? "ssh" : "local");
  const [localDir, setLocalDir] = useState(cur?.type === "local" ? cur.dir : settings.env.configDir ?? settings.env.browseRoots[0] ?? "");
  const [host, setHost] = useState(cur?.type === "ssh" ? cur.host : "");
  const [port, setPort] = useState(cur?.type === "ssh" ? String(cur.port) : "22");
  const [username, setUsername] = useState(cur?.type === "ssh" ? cur.username : "");
  const [sshDir, setSshDir] = useState(cur?.type === "ssh" ? cur.dir : "");
  const [hostKey, setHostKey] = useState<HostKeyPin | null>(cur?.type === "ssh" ? cur.hostKey : null);
  const [hostKeyOk, setHostKeyOk] = useState(cur?.type === "ssh" && !!cur.hostKey);
  const [hostBusy, setHostBusy] = useState(false);
  const [hostError, setHostError] = useState("");
  const [key, setKey] = useState<{ publicKey: string; fingerprint: string } | null>(settings.publicKey ? { publicKey: settings.publicKey, fingerprint: settings.keyFingerprint ?? "" } : null);
  const [keyError, setKeyError] = useState("");
  const [askRegen, setAskRegen] = useState(false);
  const [imageDirs, setImageDirs] = useState(settings.imageDirs);
  const [creating, setCreating] = useState<{ state: "idle" | "running" | "forbidden" } | { state: "done"; dirs: ImageDirs } | { state: "error"; message: string }>({ state: "idle" });
  const [picker, setPicker] = useState<"dir" | ImageKind | null>(null);
  const [test, setTest] = useState<{ state: "idle" | "running" | "done"; result?: TestResult; error?: string }>({ state: "idle" });
  /* null = untouched: the field then shows a guess (machine of the config folder, homepage's default port).
     Only the first setup guesses: when editing, an empty address was emptied on purpose and stays empty. */
  const [dash, setDash] = useState<string | null>(editing ? settings.dashboardUrl : settings.dashboardUrl || null);
  const dashUrl = (dash ?? `http://${(type === "ssh" && host.trim()) || location.hostname}:3000`).trim();
  const dashValid = !dashUrl || /^https?:\/\/\S+$/.test(dashUrl);
  const [container, setContainer] = useState(settings.container);
  const containerValid = /^([A-Za-z0-9][A-Za-z0-9_.-]{0,127})?$/.test(container.trim());
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");

  const connection = useMemo<Connection>(() => type === "local"
    ? { type: "local", dir: localDir.trim() }
    : { type: "ssh", host: host.trim(), port: Number(port) || 22, username: username.trim(), dir: sshDir.trim(), hostKey }, [type, localDir, host, port, username, sshDir, hostKey]);

  // When host, port or user change, a confirmed fingerprint no longer applies
  const resetHostKey = () => { setHostKey(null); setHostKeyOk(false); };

  const valid: Record<SetupStep, boolean> = {
    connection: type === "local" || (!!host.trim() && !!username.trim() && !!hostKey && hostKeyOk && !!key),
    folders: type === "local" ? !!localDir.trim() : sshDir.trim().startsWith("/"),
    homepage: dashValid && containerValid,
  };
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const changed: Record<SetupStep, boolean> = {
    connection: type !== (cur?.type ?? "local") || (cur?.type === "ssh" && !same([host.trim(), Number(port) || 22, username.trim(), hostKey?.fingerprint], [cur.host, cur.port, cur.username, cur.hostKey?.fingerprint])),
    folders: connection.dir !== cur?.dir || !same([imageDirs.icons, imageDirs.images], [settings.imageDirs.icons, settings.imageDirs.images]),
    homepage: dashUrl !== settings.dashboardUrl || container.trim() !== settings.container,
  };
  const newConnection = changed.connection || connection.dir !== cur?.dir;
  const anyChange = STEPS.some((s) => changed[s]);
  const unfinished = STEPS.find((s) => !valid[s]);

  const passed = (r?: TestResult) => !!r && r.checks.every((c) => c.ok || c.id === "files");
  const testOk = test.state === "done" && passed(test.result);
  /* true: everything works. The answer for a connection that was changed meanwhile does not count. */
  const runTest = async () => {
    setTest({ state: "running" });
    try {
      const result = await testConnection(connection);
      if (asked.current !== connection) return false;
      setTest({ state: "done", result });
      return passed(result);
    } catch (e) {
      if (asked.current === connection) setTest({ state: "done", error: messageOf(e, t) });
      return false;
    }
  };

  const doFetchHostKey = async () => {
    setHostBusy(true); setHostError("");
    try { setHostKey(await fetchHostKey(host.trim(), Number(port) || 22)); setHostKeyOk(false); }
    catch (e) { setHostError(messageOf(e, t)); }
    finally { setHostBusy(false); }
  };
  const doKeypair = async (regenerate: boolean) => {
    setKeyError(""); setAskRegen(false);
    try { const k = await ensureKeypair(regenerate); setKey({ publicKey: k.publicKey, fingerprint: k.fingerprint }); setTest({ state: "idle" }); }
    catch (e) { setKeyError(messageOf(e, t)); }
  };
  const save = async () => {
    setSaving(true); setSaveError("");
    try {
      if (editing && newConnection && !(await runTest())) return;
      const now = await saveSettings({
        ...((!editing || newConnection) && { connection }), ...((!editing || newConnection || changed.folders) && { imageDirs }),
        dashboardUrl: dashUrl, container: container.trim(), setupComplete: true,
      });
      if (!editing) { onClose(); return; }
      /* the server may have tidied up what was entered */
      setSettings(now); setImageDirs(now.imageDirs); setDash(now.dashboardUrl);
      if (now.connection) (now.connection.type === "local" ? setLocalDir : setSshDir)(now.connection.dir);
      setTest({ state: "idle" }); setSaved(true);
    } catch (e) { setSaveError(t("wizard.saveError", { message: messageOf(e, t) })); }
    finally { setSaving(false); }
  };
  useEffect(() => { if (anyChange) setSaved(false); }, [anyChange]);

  /* another folder: the server then drops the draft of the old one */
  const moved = editing && !!cur && placeOf(cur) !== placeOf(connection);

  const idx = STEPS.indexOf(step);
  const authLine = key ? `mkdir -p ~/.ssh && echo '${key.publicKey}' >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys` : "";
  const browseConnection: Connection = type === "local"
    ? { type: "local", dir: settings.env.browseRoots[0] ?? localDir }
    : { ...(connection as Extract<Connection, { type: "ssh" }>), dir: "/" };

  const chooseType = (k: "local" | "ssh") => {
    if (k !== type) setImageDirs(k === (cur?.type ?? "local") ? settings.imageDirs : { icons: "", images: "" }); // the folders belong to the other machine
    setType(k);
  };
  /* What was created or refused belongs to the connection it was asked for */
  const asked = useRef(connection);
  useEffect(() => {
    if (asked.current === connection) return;
    asked.current = connection;
    if (creating.state === "done") setImageDirs((d) => withoutCreated(d, creating.dirs));
    setCreating({ state: "idle" }); setTest({ state: "idle" });
  }, [connection]);
  const imagesTitle = useRef<HTMLHeadingElement>(null); // takes the focus: the button that filled the fields disappears
  /* Empty fields only: what the user entered stays */
  const fillImageDirs = (dirs: ImageDirs) => { imagesTitle.current?.focus(); setImageDirs((d) => ({ icons: d.icons || dirs.icons, images: d.images || dirs.images })); };
  const doCreate = async () => {
    setCreating({ state: "running" });
    try {
      const dirs = await createImageDirs(connection);
      if (asked.current !== connection) return;
      fillImageDirs(dirs); setCreating({ state: "done", dirs });
    } catch (e) { if (asked.current === connection) setCreating(e instanceof ApiError && e.code === "forbidden" ? { state: "forbidden" } : { state: "error", message: messageOf(e, t) }); }
  };
  const { found, host: mountedFrom } = settings.env.images;
  const unused = IMAGE_KINDS.filter((k) => found[k] && !imageDirs[k]);
  const example = imageDirsFor((type === "ssh" && sshDir.trim()) || "/path/to/homepage/config");
  const onHost: ImageDirs = type === "local" ? linesFor(mountedFrom ?? example, imageDirs, found) : { icons: imageDirs.icons.trim() || example.icons, images: imageDirs.images.trim() || example.images };
  const homepageLines = volumeLines(onHost, "homepage");
  const notMounted = type === "local" ? volumeLines({ icons: found.icons ? "" : onHost.icons, images: found.images ? "" : onHost.images }, "yahey") : "";
  /* homepage's picture folders, the same fields for both kinds of connection */
  const imageFields = (browseReady: boolean) => (
    <div className="mt-6">
      <h2 ref={imagesTitle} tabIndex={-1} className="mb-1 text-base font-semibold text-fg outline-none">{t("wizard.images.title")}</h2>
      <p className="mb-3 text-sm text-muted">{t(type === "local" ? "wizard.images.introLocal" : "wizard.images.introSsh")}</p>
      {type === "local" && unused.length > 0 && <Button className="mb-3" onClick={() => fillImageDirs(found)}><FolderOpen size={16} />{t("wizard.images.use", { folders: unused.map((k) => found[k]).join(", ") })}</Button>}
      {type === "ssh" && !imageDirs.icons && !imageDirs.images && (
        <Button className="mb-3" disabled={!browseReady || !sshDir.trim().startsWith("/") || creating.state === "running"} onClick={doCreate}><FolderPlus size={16} />{t("wizard.images.create")}</Button>
      )}
      <p role="status" className={creating.state === "done" ? "mb-3 text-sm text-success" : "sr-only"}>{creating.state === "done" && t("wizard.images.created")}</p>
      <div role="alert">
        {creating.state === "forbidden" && <div className="mb-3 text-sm text-danger">{t("wizard.images.forbidden", { user: username.trim() })}<CopyBox text={ownerCommand(username.trim(), example)} /></div>}
        {creating.state === "error" && <p className="mb-3 text-sm text-danger [overflow-wrap:anywhere]">{t("wizard.images.createError", { message: creating.message })}</p>}
      </div>
      {IMAGE_KINDS.map((k) => (
        <Field key={k} label={t(`wizard.images.${k}`)} hint={t(`wizard.images.${k}Hint`)}>
          {(p) => (
            <div className="flex gap-2">
              <TextInput {...p} mono value={imageDirs[k]} onChange={(e) => setImageDirs((d) => ({ ...d, [k]: e.target.value }))} spellCheck={false} />
              <Button className="shrink-0" disabled={!browseReady} onClick={() => setPicker(k)}><FolderSearch size={16} />{t("wizard.browse")}</Button>
            </div>
          )}
        </Field>
      ))}
      {homepageLines && <details key={creating.state === "done" ? "done" : "idle"} open={creating.state === "done"}>
        <summary className="cursor-pointer text-sm text-muted hover:text-fg">{t("wizard.images.compose")}</summary>
        {notMounted && <><p className="mt-3 text-sm text-fg">{t("wizard.images.forYahey")}</p><CopyBox text={notMounted} /></>}
        <p className="mt-3 text-sm text-fg">{t("wizard.images.forHomepage")}</p>
        <CopyBox text={homepageLines} />
        <p className="mt-2 text-sm text-muted">{t("wizard.images.after")}</p>
        {type === "local" && mountedFrom && <p className="mt-1 text-sm text-muted">{t("wizard.browse.hostHint")}</p>}
      </details>}
    </div>
  );

  const canBrowse = type === "local" || valid.connection;
  const sections: Record<SetupStep, () => React.ReactNode> = {
    connection: () => (
      <>
        <p className="mb-3 text-sm text-fg">{t("wizard.type.intro")}</p>
        <div role="radiogroup" aria-label={t("wizard.type.intro")} className="grid gap-3 sm:grid-cols-2">
          {([["local", Folder, "wizard.type.local", "wizard.type.localHint"], ["ssh", Server, "wizard.type.ssh", "wizard.type.sshHint"]] as const).map(([k, Icon, title, hint]) => {
            const off = k === "local" && !settings.env.localAvailable;
            return (
              <button key={k} type="button" role="radio" aria-checked={type === k} disabled={off} onClick={() => chooseType(k)}
                className={cx("flex flex-col items-start rounded-lg border p-4 text-left transition-colors disabled:opacity-50", type === k ? "border-accent bg-accent/10" : "border-line hover:border-accent")}>
                <Icon size={20} className="mb-2 text-accent" />
                <span className="block font-semibold text-fg">{t(title)}</span>
                <span className="mt-1 block text-sm text-muted">{off ? t("wizard.type.localOff") : t(hint)}</span>
              </button>
            );
          })}
        </div>
        {type === "ssh" && (
          <div className="mt-6 space-y-6">
            <div>
              <h2 className="mb-2 text-base font-semibold text-fg">{t("wizard.hostkey.title")}</h2>
              <p className="mb-3 text-sm text-muted">{t("wizard.hostkey.intro")}</p>
              <div className="grid gap-x-3 sm:grid-cols-[1fr_6rem_1fr]">
                <Field label={t("wizard.ssh.host")}>{(p) => <TextInput {...p} mono value={host} onChange={(e) => { setHost(e.target.value); resetHostKey(); }} placeholder="server.local" spellCheck={false} autoCapitalize="none" />}</Field>
                <Field label={t("wizard.ssh.port")}>{(p) => <TextInput {...p} mono value={port} inputMode="numeric" onChange={(e) => { setPort(e.target.value.replace(/\D/g, "")); resetHostKey(); }} />}</Field>
                <Field label={t("wizard.ssh.user")} hint={t("wizard.ssh.userHint")}>{(p) => <TextInput {...p} mono value={username} onChange={(e) => setUsername(e.target.value)} placeholder="homepage" spellCheck={false} autoCapitalize="none" />}</Field>
              </div>
              <Button disabled={!host.trim() || hostBusy} onClick={doFetchHostKey}>{hostBusy ? t("wizard.hostkey.fetching") : hostKey ? t("wizard.hostkey.newOne") : t("wizard.hostkey.fetch")}</Button>
              {hostError && <p role="alert" className="mt-3 rounded-md border border-danger/50 px-3 py-2 text-sm text-danger">{hostError}</p>}
              {hostKey && (
                <div className="mt-3 rounded-md border border-line-soft bg-sunken p-3">
                  <p className="text-sm text-muted">{hostKeyOk && cur?.type === "ssh" && cur.hostKey?.fingerprint === hostKey.fingerprint ? t("wizard.hostkey.saved") : t("wizard.hostkey.result", { algo: hostKey.algo })}</p>
                  <p className="mt-1 break-all font-mono text-sm text-fg">{hostKey.fingerprint}</p>
                  <p className="mt-2 text-xs text-muted">{t("wizard.hostkey.verify")}</p>
                  <code className="block break-all text-xs text-fg-2">ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub</code>
                  <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm text-fg">
                    <input type="checkbox" className="mt-1 h-4 w-4 accent-[rgb(var(--accent-strong))]" checked={hostKeyOk} onChange={(e) => setHostKeyOk(e.target.checked)} />
                    {t("wizard.hostkey.confirm")}
                  </label>
                </div>
              )}
            </div>

            <div>
              <h2 className="mb-2 text-base font-semibold text-fg">{t("wizard.key.title")}</h2>
              {!key ? (
                <Button onClick={() => doKeypair(false)}>{t("wizard.key.generate")}</Button>
              ) : (
                <>
                  <p className="mb-2 text-sm text-muted">{t("wizard.key.intro")}</p>
                  <CopyBox text={key.publicKey} />
                  <p className="mt-1 text-xs text-muted">{t("wizard.key.fingerprint", { fp: key.fingerprint })}</p>
                  <p className="mb-1 mt-3 text-sm text-muted">{t("wizard.key.command")}</p>
                  <code className="block break-all rounded-md border border-line-soft bg-sunken p-3 font-mono text-xs text-fg-2">{authLine}</code>
                  {askRegen ? (
                    <div className="mt-3 rounded-md border border-warn/50 p-3 text-sm">
                      <p className="mb-2 text-fg">{t("wizard.key.regenerateAsk")}</p>
                      <div className="flex gap-2"><Button variant="danger" size="sm" onClick={() => doKeypair(true)}>{t("wizard.key.regenerate")}</Button><Button size="sm" onClick={() => setAskRegen(false)}>{t("confirm.cancel")}</Button></div>
                    </div>
                  ) : <button type="button" className="mt-3 text-sm text-accent hover:underline" onClick={() => setAskRegen(true)}>{t("wizard.key.regenerate")}</button>}
                </>
              )}
              {keyError && <p role="alert" className="mt-3 rounded-md border border-danger/50 px-3 py-2 text-sm text-danger">{keyError}</p>}
            </div>
          </div>
        )}
      </>
    ),
    folders: () => (
      <>
        {type === "local" ? (
          <Field label={t("wizard.local.folder")} hint={t("wizard.local.hint")}>
            {(p) => (
              <div className="flex gap-2">
                <TextInput {...p} mono value={localDir} onChange={(e) => setLocalDir(e.target.value)} spellCheck={false} />
                <Button className="shrink-0" onClick={() => setPicker("dir")}><FolderSearch size={16} />{t("wizard.browse")}</Button>
              </div>
            )}
          </Field>
        ) : (
          <Field label={t("wizard.ssh.dir")} hint={t("wizard.ssh.dirHint")}>
            {(p) => (
              <div className="flex gap-2">
                <TextInput {...p} mono value={sshDir} onChange={(e) => setSshDir(e.target.value)} placeholder="/opt/homepage/config" spellCheck={false} />
                <Button className="shrink-0" disabled={!hostKey || !hostKeyOk || !key} title={t("wizard.browse.needKey")} onClick={() => setPicker("dir")}><FolderSearch size={16} />{t("wizard.browse")}</Button>
              </div>
            )}
          </Field>
        )}
        {imageFields(canBrowse)}
      </>
    ),
    homepage: () => (
      <>
        <h2 className="mb-2 text-base font-semibold text-fg">{t("wizard.dashboard.title")}</h2>
        <Field label={t("wizard.dashboard.label")} hint={t(dash === null ? "wizard.dashboard.hintGuess" : "wizard.dashboard.hint")} className="max-w-md">
          {(p) => <TextInput {...p} type="url" value={dash ?? dashUrl} invalid={!dashValid} onChange={(e) => setDash(e.target.value)} />}
        </Field>
        <h2 className="mb-1 mt-6 text-base font-semibold text-fg">{t("wizard.restart.title")}</h2>
        <p className="mb-3 text-sm text-muted">{t("wizard.restart.intro")}</p>
        <Field label={t("wizard.container.label")} hint={t("wizard.container.hint")} className="max-w-md">
          {(p) => <TextInput {...p} mono value={container} invalid={!containerValid} placeholder="homepage" onChange={(e) => setContainer(e.target.value)} spellCheck={false} autoCapitalize="none" />}
        </Field>
        {type === "ssh" ? <p className="text-sm text-muted">{t("wizard.restart.ssh")}</p>
          : settings.env.dockerProxy ? <p className="flex items-center gap-2 text-sm text-success"><Check size={16} className="shrink-0" />{t("wizard.restart.proxyOk")}</p>
          : (
            <div className="rounded-md border border-warn/50 p-3 text-sm text-fg-2">
              <p>{t("wizard.restart.noProxy")}</p>
              <details className="mt-3">
                <summary className="cursor-pointer font-medium text-fg">{t("wizard.restart.example")}</summary>
                <CopyBox text={proxyCompose((containerValid && container.trim()) || "homepage")} />
                <p className="mt-2 text-muted">{t("wizard.restart.after")}</p>
              </details>
              <a href={WHY_PROXY} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-accent underline">{t("wizard.restart.why")}<ExternalLink size={13} aria-hidden="true" /></a>
            </div>
          )}
      </>
    ),
  };
  const testReport = test.state !== "idle" && (
    <div className="mt-6 rounded-md border border-line-soft bg-sunken p-3" aria-live="polite">
      {test.state === "running" && <p className="text-sm text-muted">{t("wizard.test.running")}</p>}
      {test.error && <p role="alert" className="text-sm text-danger">{test.error}</p>}
      {test.result && (
        <>
          <ul className="space-y-2">
            {test.result.checks.map((c) => (
              <li key={c.id} className="flex items-start gap-3 text-sm">
                <span className={cx("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full", c.ok ? "bg-success/20 text-success" : c.id === "files" ? "bg-warn/20 text-warn" : "bg-danger/20 text-danger")}>
                  {c.ok ? <Check size={13} /> : <X size={13} />}
                </span>
                <span>
                  <span className="font-medium text-fg">{t(`wizard.check.${c.id}`)}</span>
                  {c.detail && c.ok && c.id !== "files" && <span className="ml-2 break-all font-mono text-xs text-muted">{c.detail}</span>}
                  {!c.ok && <span className="mt-0.5 block text-muted">{c.id === "files" ? t("wizard.test.noFiles") : t(`wizard.check.${c.id}.fail`)}{c.detail && c.id !== "files" ? <span className="block break-all font-mono text-xs text-danger">{c.detail}</span> : null}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className={cx("mt-4 text-sm font-medium", testOk ? "text-success" : "text-danger")}>{testOk ? t("wizard.test.ok") : t("wizard.test.failed")}</p>
        </>
      )}
    </div>
  );
  /* what the menu says about a part */
  const summary: Record<SetupStep, string> = {
    connection: type === "ssh" ? `${username.trim() || "…"}@${host.trim() || "…"}` : t("wizard.type.local"),
    folders: connection.dir || "…",
    homepage: !container.trim() || (type === "local" && !settings.env.dockerProxy) ? t("wizard.restart.off") : t("wizard.restart.on"),
  };
  const last = idx === STEPS.length - 1;

  return (
    <main className="min-h-full overflow-auto bg-bg p-4 sm:p-8">
      <div className={cx("mx-auto w-full rounded-xl border border-line-soft bg-surface p-6 shadow-pop", editing ? "max-w-4xl" : "max-w-2xl")}>
        <BrandTitle title={t("wizard.title")} />

        {editing ? (
          <div className="mt-5 grid gap-6 md:grid-cols-[14rem_minmax(0,1fr)]">
            <nav aria-label={t("wizard.title")} className="flex flex-col gap-1 border-line-soft max-md:border-b max-md:pb-3 md:border-r md:pr-4">
              {STEPS.map((s) => {
                const Icon = STEP_ICONS[s];
                return (
                  <button key={s} type="button" aria-current={s === step ? "page" : undefined} onClick={() => setStep(s)}
                    className={cx("flex items-start gap-2.5 rounded-lg p-2.5 text-left", s === step ? "bg-accent/15 text-accent" : "text-muted hover:bg-sunken")}>
                    <Icon size={18} className="shrink-0" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-sm font-medium text-fg">{t(`wizard.step.${s}`)}
                        {changed[s] && <span role="img" aria-label={t("wizard.unsaved")} title={t("wizard.unsaved")} className="h-2 w-2 rounded-full bg-warn" />}</span>
                      <span className="block break-words text-xs text-muted">{summary[s]}</span>
                    </span>
                  </button>
                );
              })}
            </nav>
            <fieldset disabled={saving} aria-label={t(`wizard.step.${step}`)} className="min-w-0">{sections[step]()}{testReport}</fieldset>
          </div>
        ) : (
          <>
            <ol className="my-5 flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label={t("wizard.title")}>
              {STEPS.map((s, i) => (
                <li key={s} aria-current={s === step ? "step" : undefined} className={cx("flex items-center gap-2", s === step ? "font-semibold text-accent" : i < idx ? "text-fg-2" : "text-muted")}>
                  <span className={cx("flex h-6 w-6 items-center justify-center rounded-full border text-xs", i < idx ? "border-success text-success" : s === step ? "border-accent" : "border-line")}>
                    {i < idx ? <Check size={13} /> : i + 1}</span>
                  {t(`wizard.step.${s}`)}
                </li>
              ))}
            </ol>
            <section>{sections[step]()}{step === "folders" && testReport}</section>
          </>
        )}

        {moved && <p className="mt-4 rounded-md border border-warn/50 px-3 py-2 text-sm text-warn">{t("wizard.draftDropped")}</p>}
        {saveError && <p role="alert" className="mt-4 rounded-md border border-danger/50 px-3 py-2 text-sm text-danger">{saveError}</p>}
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line-soft pt-4">
          {editing ? (
            <>
              <Button variant="ghost" disabled={saving} onClick={onClose}>{t(anyChange ? "wizard.discard" : "wizard.toEditor")}</Button>
              <span className="flex-1" />
              <span role="status" className={cx("text-sm", saved ? "text-success" : "text-muted")}>
                {saved ? t("wizard.saved") : anyChange && unfinished ? t("wizard.unfinished", { part: t(`wizard.step.${unfinished}`) }) : ""}</span>
              {step !== "homepage" && !newConnection && <Button onClick={() => void runTest()} disabled={saving || test.state === "running"}>{t("wizard.test")}</Button>}
              <Button variant="primary" onClick={save} disabled={!anyChange || !!unfinished || saving}>{t(saving ? "wizard.saving" : newConnection ? "wizard.testSave" : "wizard.save")}</Button>
            </>
          ) : (
            <>
              {idx > 0 && <Button variant="ghost" onClick={() => setStep(STEPS[idx - 1])}>{t("wizard.back")}</Button>}
              <span className="flex-1" />
              {step === "folders" && !testOk
                ? <Button variant="primary" onClick={() => void runTest()} disabled={!valid.folders || test.state === "running"}>{t("wizard.test")}</Button>
                : last ? <Button variant="primary" onClick={save} disabled={!!unfinished || !testOk || saving}>{saving ? t("wizard.saving") : t("wizard.finish")}</Button>
                : <Button variant="primary" onClick={() => setStep(STEPS[idx + 1])} disabled={!valid[step]}>{t("wizard.next")}</Button>}
            </>
          )}
        </div>
      </div>

      <FolderPicker open={!!picker} onClose={() => setPicker(null)} connection={browseConnection}
        startPath={picker && picker !== "dir" ? imageDirs[picker] : type === "local" ? localDir : sshDir}
        onPick={(p) => { if (picker && picker !== "dir") setImageDirs((d) => ({ ...d, [picker]: p })); else if (type === "local") setLocalDir(p); else setSshDir(p); }} />
    </main>
  );
}
