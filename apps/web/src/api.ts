/** Access to the server API. The session's CSRF token is sent along automatically for changes. */

import type { PatchIds } from '@hpe/core';
import type { ImageDirs } from './local-image';

export interface AuthUser { id: string; name: string }
export interface AuthState {
  version: string;
  setupRequired: boolean;
  /** The server asks for the one-time code from its log when creating the account */
  setupCodeRequired?: boolean;
  authenticated: boolean;
  /** The server was started in developer mode (HPE_DEBUG=1) */
  debug?: boolean;
  user?: AuthUser;
  csrf?: string;
}

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string, public readonly retryAfter?: number, public readonly data?: any) {
    super(message);
  }
}

/** No answer at all: server gone, connection cut. Not an ApiError, because whether the server did anything is unknown */
export class NetworkError extends Error {}
/** Error text for the user. An answer of the server says it best itself */
export const messageOf = (e: unknown, t: (key: string) => string): string =>
  (e instanceof NetworkError ? t('auth.err.network') : e instanceof Error ? e.message : String(e));

let csrf = '';
let onUnauthorized: (() => void) | null = null;
const setCsrf = (token: string | undefined) => { csrf = token ?? ''; };
export const setUnauthorizedHandler = (fn: (() => void) | null) => { onUnauthorized = fn; };

/* fetch fails with a TypeError when no answer comes. An abort stays what it is */
export const offline = (e: Error): never => { throw e.name === 'AbortError' ? e : new NetworkError(e.message); };

async function parse(res: Response): Promise<any> {
  const text = await res.text().catch(offline);
  if (!text) return {};
  try { return JSON.parse(text); } catch { return null; }
}

/** For an answer without a message of its own. HTTP/2 has no status text */
export const statusLine = (res: Response) => `HTTP ${res.status} ${res.statusText}`.trim();

/** E.g. the sign-in page of a proxy. 502: whether the server did anything is unknown */
export const notOurs = (res: Response) => new ApiError(502, 'bad-response', `Not an answer of the YAHEY! server (${statusLine(res)})`);

/** Send a change with the token of the session. Also for requests that do not go through api(), e.g. a streamed answer */
export async function withSession(send: (token: Record<string, string>) => Promise<Response>): Promise<Response> {
  const token = () => (csrf ? { 'X-HPE-CSRF': csrf } : {}) as Record<string, string>;
  const code = async (r: Response) => (await parse(r.clone()))?.error;
  let res = await send(token()).catch(offline);
  /* Signed in again in another tab: the cookie is new, the token here is not. Fetch it and try once more */
  if (res.status === 403 && (await code(res)) === 'csrf') {
    if ((await getState())?.authenticated) res = await send(token()).catch(offline);
    else onUnauthorized?.();
  }
  // expired session in the middle of work: back to the login (not during the login itself)
  if (res.status === 401 && (await code(res)) === 'unauthorized') onUnauthorized?.();
  return res;
}

export async function api<T = any>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = init.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json' };
  const file = init.body instanceof Blob ? init.body : null; // a file goes out as it is
  if (init.body !== undefined) headers['Content-Type'] = file ? 'application/octet-stream' : 'application/json';
  const res = await withSession((token) => fetch(path, { method, headers: method === 'GET' ? headers : { ...headers, ...token }, credentials: 'same-origin', body: file ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined) }));
  const data = await parse(res);
  if (!res.ok) {
    const code = data?.error ?? 'error';
    throw new ApiError(res.status, code, data?.message || statusLine(res), data?.retryAfter, data);
  }
  if (data === null) throw notOurs(res);
  return data as T;
}

/**
 * State at startup. `null` means: no server reachable (e.g. UI opened without a server).
 * Then the editor runs in the browser alone, as before.
 */
export async function getState(): Promise<AuthState | null> {
  // In the built app a server that does not answer (restart, proxy error) is a problem, not "no server": the editor
  // would otherwise open on example data and keep edits in the browser only. The dev server still allows standalone mode.
  const down = () => { if (import.meta.env.PROD) throw new Error('server not reachable'); };
  try {
    const res = await fetch('/api/state', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (!res.ok) { down(); return null; }
    const data = await parse(res);
    /* also a 404 or an HTML page from a proxy that does not pass /api on */
    if (!data || typeof data.authenticated !== 'boolean') { down(); return null; }
    setCsrf(data.csrf);
    return data as AuthState;
  } catch (e) {
    if (import.meta.env.PROD) throw e;
    return null;
  }
}

export async function login(username: string, password: string): Promise<AuthState> {
  const s = await api<AuthState>('/api/login', { method: 'POST', body: { username, password } });
  setCsrf(s.csrf);
  return s;
}
export async function setupAccount(username: string, password: string, setupCode?: string): Promise<AuthState> {
  const s = await api<AuthState>('/api/setup', { method: 'POST', body: { username, password, ...(setupCode ? { setupCode } : {}) } });
  setCsrf(s.csrf);
  return s;
}
export async function logout(): Promise<void> {
  try { await api('/api/logout', { method: 'POST', body: {} }); } finally { setCsrf(''); }
}

/* ----------------------------------------------------- Settings and connection */

export type HostKeyPin = { algo: string; fingerprint: string };
export type Connection =
  | { type: 'local'; dir: string; fromEnvironment?: boolean }
  | { type: 'ssh'; host: string; port: number; username: string; dir: string; hostKey: HostKeyPin | null };

export interface Settings {
  connection: Connection | null;
  backups: { keep: number };
  setupComplete: boolean;
  /** Address of the live dashboard, '' = none */
  dashboardUrl: string;
  /** homepage's folders for icons and backgrounds, '' = not used */
  imageDirs: ImageDirs;
  /** Name of homepage's container, '' = none; canRestart: and there is a way to Docker */
  container: string;
  canRestart: boolean;
  /** New pictures were uploaded that homepage only shows after a restart */
  restartNeeded: boolean;
  publicKey: string | null;
  keyFingerprint: string | null;
  env: { configDir: string | null; browseRoots: string[]; localAvailable: boolean; dockerProxy: boolean;
    /** `found`: picture folders mounted in YAHEY!; `host`: where they are or belong on the Docker host, null if unknown */
    images: { found: ImageDirs; host: ImageDirs | null } };
}
export interface TestCheck { id: string; ok: boolean; detail?: string }
export interface TestResult { ok: boolean; checks: TestCheck[]; files: string[] }
export interface DirEntry { name: string; path: string; looksLikeConfig: boolean }

export interface ConnectionStatus { ok: boolean; reason?: string; message?: string }
export const getConnectionStatus = () => api<ConnectionStatus>('/api/connection/status');
export const getSettings = () => api<Settings>('/api/settings');
export const saveSettings = (body: { connection?: Connection; backups?: { keep: number }; setupComplete?: boolean; dashboardUrl?: string; imageDirs?: ImageDirs; container?: string; restartNeeded?: false }) =>
  api<Settings>('/api/settings', { method: 'PUT', body });
/** Creates homepage's picture folders on the SSH machine; the server derives the paths from the config folder */
export const createImageDirs = async (connection: Connection) => (await api<{ dirs: ImageDirs }>("/api/connection/image-dirs", { method: "POST", body: { connection } })).dirs;
/** What Docker says about homepage */
export interface HomepageStatus {
  version: string;
  /** Picture folders homepage does not have (`mounted` = '') or seems to take from another place than YAHEY!. `host`: where YAHEY! has them, '' = unknown */
  folders: Partial<Record<keyof ImageDirs, { host: string; mounted: string }>>;
}
/** `known`: null = Docker cannot be asked or did not answer */
export const getHomepage = () => api<{ known: HomepageStatus | null; restartNeeded: boolean }>('/api/homepage');
/** `state`: how homepage is after the restart, null = Docker cannot be asked */
export const restartHomepage = () => api<{ restartNeeded: boolean; state: 'ready' | 'starting' | 'down' | null }>('/api/homepage/restart', { method: 'POST', body: {} });
/** At most 20 addresses per call; returns only those with a problem */
export const checkLinks = (urls: string[]) => api<{ problems: Record<string, number | 'down'> }>('/api/links/check', { method: 'POST', body: { urls } }).then((r) => r.problems);
export const fetchHostKey = (host: string, port: number) => api<HostKeyPin>('/api/connection/hostkey', { method: 'POST', body: { host, port } });
export const ensureKeypair = (regenerate = false) =>
  api<{ publicKey: string; fingerprint: string; created: boolean }>('/api/connection/keypair', { method: 'POST', body: { regenerate } });
export const testConnection = (connection?: Connection) => api<TestResult>('/api/connection/test', { method: 'POST', body: connection ? { connection } : {} });
export const browseFolders = (connection: Connection, path: string) =>
  api<{ entries: DirEntry[]; hostPath?: string }>('/api/connection/browse', { method: 'POST', body: { connection, path } });

/* ----------------------------------------------------- Files, draft, publishing */

export interface LiveFile { name: string; size: number; mtimeMs: number; hash: string; text: string }
export interface Draft { cfg: any; baseHashes: Record<string, string | null>; savedAt: string }
export interface PublishBody {
  files: Record<string, { gen: string; base?: string; ids?: PatchIds; text?: string }>;
  baseHashes: Record<string, string | null>;
  force?: boolean;
  label?: string;
  /** savedAt of the draft this window knows (null = none): only that one is removed */
  draft: string | null;
}
export interface PublishResult {
  written: Array<{ name: string; hash: string; text: string; preserved: boolean }>;
  unchanged: string[];
  backup: string | null;
  removedBackups: string[];
  /** Another window saved a newer draft, it is still there */
  draftKept?: boolean;
}

export const getLiveFiles = () => api<{ files: LiveFile[] }>('/api/config').then((r) => r.files);
export const getDraft = () => api<{ draft: Draft | null }>('/api/draft').then((r) => r.draft);
/** `expect` = savedAt of the draft this window last saw (null = none); the server refuses with "draft-conflict" if it changed meanwhile */
export const putDraft = (cfg: unknown, baseHashes: Record<string, string | null>, expect: string | null) =>
  api<{ savedAt: string }>('/api/draft', { method: 'PUT', body: { cfg, baseHashes, expect } });
/** With `expect` the server removes the draft only if it is still the one this window saw (409 "draft-conflict" otherwise) */
export const deleteDraft = (expect?: string | null) => api(`/api/draft${expect ? `?expect=${encodeURIComponent(expect)}` : ''}`, { method: 'DELETE' });
export const publishFiles = (body: PublishBody) => api<PublishResult>('/api/publish', { method: 'POST', body });

/* ----------------------------------------------------- Log */

export interface LogEntry { t: number; level: string; part: string; msg: string }
/** Levels chosen in the app; what is missing follows HPE_LOG_LEVEL (`base`) */
export interface LogChoice { level?: string; parts?: Record<string, string> }
export const getLog = () => api<{ entries: LogEntry[]; base: string; choice: LogChoice }>('/api/log');
export const setLogLevels = (choice: LogChoice) => api<{ base: string; choice: LogChoice }>('/api/log/levels', { method: 'PUT', body: choice });
/** entries null = homepage writes no log file into the config folder */
export const getHomepageLog = () => api<{ entries: LogEntry[] | null }>('/api/log/homepage');

/* ----------------------------------------------------- Backups and account */

export interface BackupMeta { id: string; createdAt: string; kind: 'auto' | 'manual' | 'restore'; label?: string; place?: string; files: Array<{ name: string; size: number; hash: string }> }
export interface RestoreResult { restored: string[]; removed: string[]; unchanged: string[]; safety: string; removedBackups: string[] }

export const listBackups = () => api<{ backups: BackupMeta[]; keep: number; place?: string }>('/api/backups');
export const readBackup = (id: string) => api<{ meta: BackupMeta; files: Array<{ name: string; text: string }> }>(`/api/backups/${id}`);
export const createBackup = (label?: string) => api<{ backup: BackupMeta }>('/api/backups', { method: 'POST', body: label ? { label } : {} });
export const restoreBackup = (id: string) => api<RestoreResult>(`/api/backups/${id}/restore`, { method: 'POST', body: {} });
export const deleteBackup = (id: string) => api(`/api/backups/${id}`, { method: 'DELETE' });

/** Change username/password. The session is renewed in the process: the new CSRF token must be adopted immediately. */
export async function changeAccount(body: { currentPassword: string; newUsername?: string; newPassword?: string }): Promise<AuthState> {
  const s = await api<AuthState>('/api/account', { method: 'POST', body });
  setCsrf(s.csrf);
  return s;
}
