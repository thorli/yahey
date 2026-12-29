import path from 'node:path';
import { IMAGE_KINDS, queue } from '@hpe/core';
import type { ImageKind } from '@hpe/core';
import type { DataStore } from './data-store';
import { LOG_PARTS, isLogLevel } from './log';
import type { LogChoice, LogPart } from './log';

export interface HostKeyPin { algo: string; /** as in OpenSSH: "SHA256:" plus Base64 without padding */ fingerprint: string }

export type Connection =
  | { type: 'local'; dir: string }
  | { type: 'ssh'; host: string; port: number; username: string; dir: string; hostKey: HostKeyPin | null };

/** homepage's picture folders on the connected machine, '' = not used */
export type ImageDirs = Record<ImageKind, string>;

export interface Settings {
  connection: Connection | null;
  /** Number of backup sets kept (per publication) */
  backups: { keep: number };
  /** The setup wizard was completed */
  setupComplete: boolean;
  /** Address of the live homepage dashboard for the link above the preview, '' = none */
  dashboardUrl: string;
  imageDirs: ImageDirs;
  /** Log levels chosen in the app */
  log: LogChoice;
  /** Name of homepage's container for the restart button, '' = no button */
  container: string;
  /** New pictures were uploaded that homepage only shows after a restart */
  restartNeeded: boolean;
  /** When homepage had started (as Docker says) at the last upload, '' = unknown. A later start has seen the pictures. */
  homepageStart: string;
}

const DEFAULT_SETTINGS: Settings = { connection: null, backups: { keep: 5 }, setupComplete: false, dashboardUrl: '', imageDirs: { icons: '', images: '' }, log: {}, container: '', restartNeeded: false, homepageStart: '' };

export class ValidationError extends Error {
  constructor(public readonly field: string, message: string) { super(message); }
}

const HOST_RE = /^(?:[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?|[0-9A-Fa-f:]{2,45})$/;
const USER_RE = /^[A-Za-z_][A-Za-z0-9_.-]{0,31}$/;
const FP_RE = /^SHA256:[A-Za-z0-9+/]{43}$/;
const ALGO_RE = /^[a-z0-9@.-]{3,64}$/;

const obj = (v: unknown, field: string): Record<string, unknown> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new ValidationError(field, 'Object expected');
  return v as Record<string, unknown>;
};
const str = (v: unknown, field: string): string => {
  if (typeof v !== 'string') throw new ValidationError(field, 'Text expected');
  return v;
};

/** Path on the target machine (POSIX): absolute, without ".." and control characters, without a trailing slash. */
export function parseRemoteDir(v: unknown, field = 'dir'): string {
  const raw = str(v, field).trim();
  if (!raw.startsWith('/') || raw.length > 1024 || /[\u0000-\u001f]/.test(raw)) throw new ValidationError(field, 'The folder must be an absolute path');
  if (raw.split('/').includes('..')) throw new ValidationError(field, 'The path must not contain ".."');
  const n = path.posix.normalize(raw);
  return n.length > 1 ? n.replace(/\/+$/, '') : n;
}

export function parseLocalDir(v: unknown, field = 'dir'): string {
  const dir = str(v, field).trim();
  if (!dir || dir.length > 1024 || /\u0000/.test(dir)) throw new ValidationError(field, 'Folder missing');
  return dir;
}

/** Validates both picture folders like the config folder of the same connection; empty stays empty. */
export function parseImageDirs(input: unknown, type: Connection['type']): ImageDirs {
  const o = obj(input, 'imageDirs');
  const parse = type === 'ssh' ? parseRemoteDir : parseLocalDir;
  return Object.fromEntries(IMAGE_KINDS.map((k) => [k, o[k] === '' ? '' : parse(o[k], k)])) as ImageDirs;
}

/** Validates a connection from the browser. Returns a sanitized copy (known fields only). */
export function parseConnection(input: unknown, opts: { requireHostKey?: boolean } = {}): Connection {
  const o = obj(input, 'connection');
  if (o.type === 'local') return { type: 'local', dir: parseLocalDir(o.dir) };
  if (o.type === 'ssh') {
    const host = str(o.host, 'host').trim();
    if (!HOST_RE.test(host)) throw new ValidationError('host', 'Invalid host name or address');
    const port = o.port === undefined ? 22 : Number(o.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new ValidationError('port', 'Invalid port');
    const username = str(o.username, 'username').trim();
    if (!USER_RE.test(username)) throw new ValidationError('username', 'Invalid username');
    let hostKey: HostKeyPin | null = null;
    if (o.hostKey !== null && o.hostKey !== undefined) {
      const h = obj(o.hostKey, 'hostKey');
      const fingerprint = str(h.fingerprint, 'hostKey');
      const algo = str(h.algo, 'hostKey');
      if (!FP_RE.test(fingerprint) || !ALGO_RE.test(algo)) throw new ValidationError('hostKey', 'Invalid host fingerprint');
      hostKey = { algo, fingerprint };
    }
    if (opts.requireHostKey && !hostKey) throw new ValidationError('hostKey', 'The host fingerprint must be confirmed');
    return { type: 'ssh', host, port, username, dir: parseRemoteDir(o.dir), hostKey };
  }
  throw new ValidationError('type', 'Unknown connection type');
}

/** Levels from the log page: an empty choice means "as HPE_LOG_LEVEL says" */
export function parseLogChoice(input: unknown): LogChoice {
  const o = obj(input, 'log');
  const level = (v: unknown) => { if (!isLogLevel(v)) throw new ValidationError('log', 'Unknown log level'); return v; };
  const parts = Object.entries(obj(o.parts ?? {}, 'log')).map(([k, v]) => {
    if (!LOG_PARTS.includes(k as LogPart)) throw new ValidationError('log', 'Unknown part of the log');
    return [k, level(v)];
  });
  return { ...(o.level === undefined ? {} : { level: level(o.level) }), parts: Object.fromEntries(parts) };
}

export function parseKeep(v: unknown): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 50) throw new ValidationError('keep', 'The number must be between 1 and 50');
  return n;
}

/** Address of the dashboard: empty or an http(s) address. */
export function parseDashboardUrl(v: unknown): string {
  const raw = str(v, 'dashboardUrl').trim();
  if (!raw) return '';
  let ok = raw.length <= 2048;
  try { ok &&= /^https?:$/.test(new URL(raw).protocol); } catch { ok = false; }
  if (!ok) throw new ValidationError('dashboardUrl', 'The dashboard address must start with http:// or https://');
  return raw;
}

/** Name of a container: empty or as Docker allows it. Nothing in it means anything to a shell (see SshStore.restartContainer). */
export function parseContainer(v: unknown): string {
  const raw = str(v, 'container').trim();
  if (raw && !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(raw)) throw new ValidationError('container', 'Invalid container name');
  return raw;
}

const FILE = 'settings.json';

export class SettingsStore {
  private current: Settings = structuredClone(DEFAULT_SETTINGS);
  /** Why the saved connection was left out when loading */
  connectionError: Error | null = null;
  /** Other saved values that were not valid when loading: their default applies, and the next save writes it over them */
  problems: string[] = [];
  private readonly inOrder = queue();
  constructor(private readonly data: DataStore) {}

  async load(): Promise<Settings> {
    const saved = await this.data.readJson<Partial<Settings>>(FILE, {});
    let connection: Connection | null = null;
    try { connection = saved.connection ? parseConnection(saved.connection) : null; } catch (e) { this.connectionError = e as Error; }
    this.problems = [];
    const valid = <T>(name: string, value: unknown, parse: (v: unknown) => T, fallback: T): T => {
      if (!value) return fallback;
      try { return parse(value); } catch (e) { this.problems.push(`${name}: ${(e as Error).message}`); return fallback; }
    };
    const keep = valid('backups', saved.backups, (v) => parseKeep((v as Settings['backups']).keep), DEFAULT_SETTINGS.backups.keep);
    const dashboardUrl = valid('dashboardUrl', saved.dashboardUrl, parseDashboardUrl, '');
    const imageDirs = valid('imageDirs', saved.imageDirs, (v) => parseImageDirs(v, connection?.type ?? 'local'), DEFAULT_SETTINGS.imageDirs);
    const log = valid('log', saved.log, parseLogChoice, DEFAULT_SETTINGS.log);
    const container = valid('container', saved.container, parseContainer, '');
    this.current = { connection, backups: { keep }, setupComplete: saved.setupComplete === true, dashboardUrl, imageDirs, log, container, restartNeeded: saved.restartNeeded === true, homepageStart: typeof saved.homepageStart === 'string' ? saved.homepageStart : '' };
    return this.get();
  }

  get(): Settings { return structuredClone(this.current); }

  /** Changes only the given fields. One after another, and valid only once written: after an error the old settings still apply. */
  save(patch: Partial<Settings>): Promise<void> {
    return this.inOrder(async () => {
      const given = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
      const next: Settings = structuredClone({ ...this.current, ...given });
      await this.data.writeJson(FILE, next);
      this.current = next;
    });
  }
}
