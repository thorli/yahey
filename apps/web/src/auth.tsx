// Login and initial setup. Without a reachable server the editor runs alone in the browser, as before.
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Eye, EyeOff } from "lucide-react";
import { ApiError, getHomepage, getSettings, getState, login, logout as apiLogout, setupAccount, setUnauthorizedHandler } from "./api";
import type { ImageDirs } from "./local-image";
import type { AuthUser, HomepageStatus, Settings } from "./api";
import { BrandHero, BrandTitle, Button, Dialog, Field, IconButton, TextInput, cx } from "./ui";
import { t } from "./static-t";
import { Wizard } from "./wizard";
import { DebugProvider } from "./debug";

/** Message for an error answer of the server */
export function errorText(e: unknown): string {
  if (!(e instanceof ApiError)) return t("auth.err.network");
  switch (e.code) {
    case "invalid-credentials": return t("auth.err.invalid");
    case "too-many-attempts": return t("auth.err.locked", { seconds: e.retryAfter ?? 60 });
    case "too-short": return t("auth.err.tooShort");
    case "too-long": return t("auth.err.tooLong");
    case "too-common": return t("auth.err.tooCommon");
    case "same-as-username": return t("auth.err.sameAsUsername");
    case "not-found": return t("auth.err.setupDone");
    case "setup-code": return t("auth.err.setupCode");
    default: return e.status >= 500 ? t("auth.err.server") : t("auth.err.badInput");
  }
}

/** The session is over: the sign-in page says so already */
export const signedOut = (e: unknown) => e instanceof ApiError && e.status === 401;

/* --------------------------------------------------------------- Parts */

function PasswordField({ label, value, onChange, autoComplete, autoFocus, describedBy }: {
  label: string; value: string; onChange: (v: string) => void; autoComplete: string; autoFocus?: boolean; describedBy?: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <Field label={label}>
      {(p) => (
        <div className="relative">
          <TextInput {...p} aria-describedby={describedBy} type={shown ? "text" : "password"} value={value} autoFocus={autoFocus}
            autoComplete={autoComplete} spellCheck={false} autoCapitalize="none" maxLength={128} className="pr-11"
            onChange={(e) => onChange(e.target.value)} />
          <IconButton size="sm" label={shown ? t("auth.hide") : t("auth.show")} onClick={() => setShown((s) => !s)}
            className="absolute right-1 top-1/2 -translate-y-1/2">
            {shown ? <EyeOff size={16} /> : <Eye size={16} />}
          </IconButton>
        </div>
      )}
    </Field>
  );
}

/** Strength by length: long phrases count more than variety of characters. The server does the actual check. */
function Strength({ password }: { password: string }) {
  const n = [...password].length;
  const level = n < 8 ? 0 : n < 12 ? 1 : n < 16 ? 2 : 3;
  const names = ["short", "ok", "good", "strong"] as const;
  const colors = ["bg-danger", "bg-warn", "bg-accent", "bg-success"];
  return (
    <div className="-mt-2 mb-4" aria-live="polite">
      <div className="flex gap-1" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => <span key={i} className={cx("h-1.5 flex-1 rounded-full", password && i <= level ? colors[level] : "bg-line-soft")} />)}
      </div>
      <p className="mt-1 text-xs text-muted">{password ? t("auth.strength", { level: t(`auth.strength.${names[level]}`) }) : " "}</p>
    </div>
  );
}

/** Card of the pages before the editor. `hero`: with the large logo of the sign-in page */
function Shell({ title, intro, hero, children }: { title: string; intro?: string; hero?: boolean; children: React.ReactNode }) {
  return (
    <main className="flex min-h-full items-center justify-center bg-bg p-6">
      <div className={cx("w-full max-w-sm rounded-xl border border-line-soft bg-surface p-6 shadow-pop", hero && "mt-16")}>
        {hero ? <BrandHero title={title} /> : <div className="mb-4"><BrandTitle title={title} /></div>}
        {intro && <p className="mb-4 text-sm text-muted">{intro}</p>}
        {children}
      </div>
    </main>
  );
}

/* ------------------------------------------------------------------ Pages */

function LoginPage({ intro, onDone }: { intro?: string; onDone: (user: AuthUser) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try { const s = await login(username, password); onDone(s.user!); }
    catch (err) { setError(errorText(err)); setPassword(""); }
    finally { setBusy(false); }
  };
  return (
    <Shell hero title={t("auth.loginTitle")} intro={intro}>
      <form onSubmit={submit} noValidate>
        <Field label={t("auth.username")}>
          {(p) => <TextInput {...p} value={username} autoFocus autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={64} onChange={(e) => setUsername(e.target.value)} />}
        </Field>
        <PasswordField label={t("auth.password")} value={password} onChange={setPassword} autoComplete="current-password" describedBy={error ? "auth-error" : undefined} />
        {error && <p id="auth-error" role="alert" className="mb-4 rounded-md border border-danger/50 px-3 py-2 text-sm text-danger">{error}</p>}
        <Button type="submit" variant="primary" className="w-full" disabled={busy || !username || !password}>{busy ? t("auth.working") : t("auth.signIn")}</Button>
      </form>
    </Shell>
  );
}

/** The session ran out while working: sign in on top of the editor, which keeps everything not saved yet */
function LoginOverlay({ onDone }: { onDone: (user: AuthUser) => void }) {
  const stay = (e: Event) => e.preventDefault();
  return (
    <DialogPrimitive.Root open>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content aria-describedby={undefined} onEscapeKeyDown={stay} onInteractOutside={stay} className="fixed inset-0 z-[100] overflow-auto bg-bg focus:outline-none">
          <DialogPrimitive.Title className="sr-only">{t("auth.loginTitle")}</DialogPrimitive.Title>
          <LoginPage intro={t("auth.expired")} onDone={onDone} />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function SetupPage({ codeRequired, onDone }: { codeRequired: boolean; onDone: (user: AuthUser) => void }) {
  const [username, setUsername] = useState("admin");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mismatch = repeat !== "" && repeat !== password;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== repeat) { setError(t("auth.err.mismatch")); return; }
    setBusy(true); setError("");
    try { const s = await setupAccount(username, password, code.trim()); onDone(s.user!); }
    catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  };
  return (
    <Shell title={t("auth.setupTitle")} intro={t("auth.setupIntro")}>
      <form onSubmit={submit} noValidate>
        {codeRequired && (
          <Field label={t("auth.setupCode")} hint={t("auth.setupCodeHint")}>
            {(p) => <TextInput {...p} value={code} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={64} autoFocus onChange={(e) => setCode(e.target.value)} />}
          </Field>
        )}
        <Field label={t("auth.username")}>
          {(p) => <TextInput {...p} value={username} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={64} onChange={(e) => setUsername(e.target.value)} />}
        </Field>
        <PasswordField label={t("auth.password")} value={password} onChange={setPassword} autoComplete="new-password" autoFocus={!codeRequired} describedBy="auth-hint" />
        <Strength password={password} />
        <p id="auth-hint" className="-mt-2 mb-4 text-xs text-muted">{t("auth.hintLength")}</p>
        <PasswordField label={t("auth.passwordRepeat")} value={repeat} onChange={setRepeat} autoComplete="new-password" />
        {(error || mismatch) && <p role="alert" className="mb-4 rounded-md border border-danger/50 px-3 py-2 text-sm text-danger">{mismatch ? t("auth.err.mismatch") : error}</p>}
        <Button type="submit" variant="primary" className="w-full" disabled={busy || !username.trim() || !password || mismatch || (codeRequired && !code.trim())}>{busy ? t("auth.working") : t("auth.createAccount")}</Button>
      </form>
    </Shell>
  );
}

/* ------------------------------------------------------------------- Gate */

interface AuthCtx { mode: "server" | "standalone"; user: AuthUser | null; /** server version, empty without a server */ version: string; logout: () => Promise<void>; openSetup: () => void; updateUser: (user: AuthUser) => void; /** address of the live dashboard, '' = none */ dashboardUrl: string; imageDirs: ImageDirs; /** homepage's container can be restarted */ canRestart: boolean; /** new pictures were uploaded that homepage only shows after a restart */ restartNeeded: boolean; setRestartNeeded: (needed: boolean) => void; /** what Docker last said about homepage */ homepage: HomepageStatus; /** false = Docker did not answer, the last state stays */ refreshHomepage: () => Promise<boolean>; /** show replaced pictures anew */ refreshImages: () => void; /** counts up when someone signs in again after the session ran out */ session: number }
const NO_DIRS: ImageDirs = { icons: "", images: "" };
const NO_STATUS: HomepageStatus = { version: "", folders: {} };
const Ctx = createContext<AuthCtx>({ mode: "standalone", user: null, version: "", logout: async () => {}, openSetup: () => {}, updateUser: () => {}, dashboardUrl: "", imageDirs: NO_DIRS, canRestart: false, restartNeeded: false, setRestartNeeded: () => {}, homepage: NO_STATUS, refreshHomepage: async () => false, refreshImages: () => {}, session: 0 });
export const useAuth = () => useContext(Ctx);

type Phase = { k: "loading" } | { k: "down" } | { k: "standalone" } | { k: "setup"; code: boolean } | { k: "login" } | { k: "ready"; user: AuthUser; debug: boolean; version: string; expired?: boolean };

/** Shows setup, login or the editor depending on the server state. */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const [phase, setPhase] = useState<Phase>({ k: "loading" });
  /* Setup wizard: automatically the first time, later via the gear or the plug in the header */
  const [wizard, setWizard] = useState<{ settings: Settings; editing: boolean } | null>(null);
  const [dashboardUrl, setDashboardUrl] = useState("");
  const [imageDirs, setImageDirs] = useState(NO_DIRS);
  const [canRestart, setCanRestart] = useState(false);
  const [restartNeeded, setRestartNeeded] = useState(false);
  const [homepage, setHomepage] = useState(NO_STATUS);
  const [session, setSession] = useState(0);
  /* What failed without a place of its own to say so; the editor stays open behind it */
  const [problem, setProblem] = useState("");
  const refreshImages = useCallback(() => setImageDirs((d) => ({ ...d })), []); // a new object: everything that shows a picture works out its address again
  const settingsFailed = (e: unknown) => { if (!signedOut(e)) setProblem(t("auth.settingsFailed", { reason: errorText(e) })); };
  const openSetup = useCallback(() => { getSettings().then((s) => setWizard({ settings: s, editing: s.setupComplete })).catch(settingsFailed); }, []);

  useEffect(() => {
    let alive = true;
    getState().then((s) => {
      if (!alive) return;
      if (!s) setPhase({ k: "standalone" });
      else if (s.setupRequired && !s.authenticated) setPhase({ k: "setup", code: !!s.setupCodeRequired });
      else if (!s.authenticated || !s.user) setPhase({ k: "login" });
      else setPhase({ k: "ready", user: s.user, debug: !!s.debug, version: s.version });
    }).catch(() => { if (alive) setPhase({ k: "down" }); });
    setUnauthorizedHandler(() => setPhase((p) => (p.k === "ready" ? { ...p, expired: true } : p)));
    return () => { alive = false; setUnauthorizedHandler(null); };
  }, []);

  useEffect(() => {
    if (phase.k !== "ready") return;
    getSettings().then((s) => { setDashboardUrl(s.dashboardUrl); setImageDirs(s.imageDirs); setCanRestart(s.canRestart); setRestartNeeded(s.restartNeeded); if (!s.setupComplete) setWizard({ settings: s, editing: false }); }).catch(settingsFailed);
  }, [phase.k, wizard === null, session]); // again after the wizard closes: it may have changed the address or the folders. And after signing in again: it may have failed before

  const refreshHomepage = useCallback(async () => {
    const s = await getHomepage();
    if (s.known) setHomepage(s.known);
    if (!s.restartNeeded) setRestartNeeded(false); // homepage was restarted elsewhere
    return !!s.known;
  }, []);
  /* Again when the tab comes back: homepage may have been restarted or set up anew in between. Also after the wizard: loading the settings again makes a new imageDirs */
  useEffect(() => {
    if (phase.k !== "ready" || !canRestart) { setHomepage(NO_STATUS); return; }
    const look = () => { if (!document.hidden) refreshHomepage().catch(() => {}); }; // only adds hints; a server that is gone is reported elsewhere
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [phase.k, canRestart, imageDirs, session]);

  const updateUser = useCallback((user: AuthUser) => setPhase((p) => (p.k === "ready" ? { ...p, user } : p)), []);
  /* After setup or login: open the editor and ask the server whether developer mode is enabled */
  const enter = useCallback((user: AuthUser) => {
    setPhase({ k: "ready", user, debug: false, version: "" });
    getState().then((s) => { if (s) setPhase((p) => (p.k === "ready" ? { ...p, debug: !!s.debug, version: s.version } : p)); });
  }, []);
  const enterAgain = useCallback((user: AuthUser) => {
    setPhase((p) => (p.k === "ready" ? { ...p, user, expired: false } : p));
    setSession((n) => n + 1);
  }, []);
  const logout = useCallback(async () => {
    try { await apiLogout(); }
    catch (e) { if (!signedOut(e)) { setProblem(t("auth.logoutFailed", { reason: errorText(e) })); return; } }
    setWizard(null); setPhase({ k: "login" });
  }, []);

  if (phase.k === "loading") return <div className="min-h-full bg-bg" aria-busy="true" />;
  if (phase.k === "down") {
    return (
      <Shell title={t("auth.err.network")}>
        <Button variant="primary" className="w-full" onClick={() => location.reload()}>{t("sync.retry")}</Button>
      </Shell>
    );
  }
  if (phase.k === "setup") return <SetupPage codeRequired={phase.code} onDone={enter} />;
  if (phase.k === "login") return <LoginPage onDone={enter} />;
  return (
    <DebugProvider available={phase.k === "ready" && phase.debug}>
    <Ctx.Provider value={{ mode: phase.k === "ready" ? "server" : "standalone", user: phase.k === "ready" ? phase.user : null, version: phase.k === "ready" ? phase.version : "", logout, openSetup, updateUser, dashboardUrl, imageDirs, canRestart, restartNeeded, setRestartNeeded, homepage, refreshHomepage, refreshImages, session }}>
      {wizard
        ? <Wizard settings={wizard.settings} editing={wizard.editing} onClose={() => { setHomepage(NO_STATUS); setWizard(null); }} />
        : children}
      <Dialog open={!!problem} onOpenChange={() => setProblem("")} title={t("auth.problem")} size="sm"
        footer={<Button autoFocus onClick={() => setProblem("")}>{t("dialog.close")}</Button>}>
        <p role="alert" className="text-sm text-fg">{problem}</p>
      </Dialog>
      {phase.k === "ready" && phase.expired && <LoginOverlay onDone={enterAgain} />}
    </Ctx.Provider>
    </DebugProvider>
  );
}
