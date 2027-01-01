import { createHash, randomBytes } from 'node:crypto';
import path from 'node:path';
import { Client } from '../ssh2-compat';
import type { SFTPWrapper } from '../ssh2-compat';
import { CONFIG_FILES, HOMEPAGE_LOG, imageDirsFor, isConfigFileName, isImageName } from '@hpe/core';
import type { ConfigFileName, ConfigStore, ConnectionTestResult, DirEntry, FileInfo, ImageKind } from '@hpe/core';
import { accessLost, sameAccess, sha256 } from '../fsutil';
import type { HostKeyPin } from '../settings';
import { ConnectorError, textOf } from './local';
import { INSPECT_FORMAT, INSPECT_TIMEOUT, parseInspect } from '../homepage-info';
import type { HomepageInfo } from '../homepage-info';
import { SILENT } from '../log';
import type { Logger } from '../log';

const posix = path.posix;
const S_IFMT = 0o170000;
const S_IFDIR = 0o040000;
const S_IFREG = 0o100000;
const NO_SUCH_FILE = 2;
const PERMISSION_DENIED = 3;

/* --------------------------------------------------------- Host key */

/** Fingerprint as in OpenSSH: "SHA256:" plus Base64 without padding */
export const fingerprintOf = (blob: Buffer): string => 'SHA256:' + createHash('sha256').update(blob).digest('base64').replace(/=+$/, '');

/** Algorithm from the key blob (first field: length plus name) */
export function algoOf(blob: Buffer): string {
  if (blob.length < 4) return 'unknown';
  const len = blob.readUInt32BE(0);
  return blob.subarray(4, 4 + len).toString('ascii') || 'unknown';
}

/**
 * Queries a machine's host key **without logging in**: the connection attempt is aborted
 * as soon as the key is known. This way credentials never go to a machine that has not been verified yet.
 */
export function probeHostKey(host: string, port: number, timeoutMs = 8000): Promise<HostKeyPin> {
  return new Promise((resolve, reject) => {
    const client = new Client();
    let result: HostKeyPin | null = null;
    const done = (err: ConnectorError | null) => { client.removeAllListeners(); client.on('error', () => {}); client.destroy(); if (result) resolve(result); else reject(err ?? new ConnectorError('CONNECT', 'No host key received')); };
    client.on('error', (e) => done(new ConnectorError('CONNECT', describe(e))));
    client.on('close', () => done(null));
    client.connect({
      host, port, username: 'probe', readyTimeout: timeoutMs,
      hostVerifier: (key: Buffer) => { result = { algo: algoOf(key), fingerprint: fingerprintOf(key) }; setImmediate(() => done(null)); return false; },
    });
  });
}

function describe(e: unknown): string {
  const err = e as NodeJS.ErrnoException & { level?: string };
  if (err.code === 'ECONNREFUSED') return 'Connection refused (is SSH running on this port?)';
  if (err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN') return 'Host not found';
  if (err.code === 'EHOSTUNREACH' || err.code === 'ENETUNREACH') return 'Host unreachable';
  if (err.level === 'client-timeout' || /timed out/i.test(err.message)) return 'Timed out while connecting';
  return err.message || 'Connection failed';
}

/* ----------------------------------------------------------------- Store */

export interface SshParams {
  host: string;
  port: number;
  username: string;
  privateKey: string;
  /** mandatory: without a confirmed fingerprint no connection is made */
  hostKey: HostKeyPin;
  dir: string;
}

interface Session { client: Client; sftp: SFTPWrapper }

export class SshStore implements ConfigStore {
  private session: Promise<Session> | null = null;
  private idle: NodeJS.Timeout | null = null;
  /** Calls under way: only without any does the idle time run */
  private busy = 0;

  constructor(private readonly p: SshParams, private readonly timeoutMs = 10_000, private readonly idleMs = 30_000, private readonly log: Logger = SILENT) {}

  /* ---- Connection ---- */

  private open(onClose: () => void): Promise<Session> {
    return new Promise((resolve, reject) => {
      const client = new Client();
      client.setMaxListeners(0); // every call under way listens for the end of the connection
      let hostKeyRejected = false;
      let settled = false;
      const fail = (e: ConnectorError) => { if (!settled) { settled = true; reject(e); } };
      client.on('ready', () => {
        client.setNoDelay(true); // SFTP sends many small requests one after the other: each would wait some 40 ms for the last answer to be confirmed
        client.sftp((err, sftp) => {
          if (err) { client.end(); return fail(new ConnectorError('CONNECT', 'SFTP not available: ' + err.message)); }
          /* only the SFTP channel ended, e.g. its process on the host: without it the connection is of no use, and the next call opens a new one */
          sftp.on('close', () => { onClose(); client.end(); });
          settled = true;
          this.log.debug(`SSH connection to ${this.p.host}:${this.p.port} opened`);
          client.once('close', () => this.log.debug(`SSH connection to ${this.p.host}:${this.p.port} closed`));
          resolve({ client, sftp });
        });
      });
      client.on('error', (e: Error & { level?: string }) => {
        if (hostKeyRejected) return fail(new ConnectorError('HOSTKEY', 'The host key has changed. Connection aborted for security reasons.'));
        if (e.level === 'client-authentication') return fail(new ConnectorError('AUTH', 'Sign-in with the key was rejected'));
        fail(new ConnectorError('CONNECT', describe(e)));
      });
      client.on('close', () => { onClose(); if (!settled) fail(new ConnectorError('CONNECT', 'Connection closed')); });
      client.connect({
        host: this.p.host, port: this.p.port, username: this.p.username, privateKey: this.p.privateKey,
        readyTimeout: this.timeoutMs, keepaliveInterval: 15_000, keepaliveCountMax: 3, tryKeyboard: false,
        hostVerifier: (key: Buffer) => {
          const ok = fingerprintOf(key) === this.p.hostKey.fingerprint;
          if (!ok) hostKeyRejected = true;
          return ok;
        },
      });
    });
  }

  private connect(): Promise<Session> {
    if (!this.session) {
      /* an old connection that closes late must not drop the reference to a newer one (it would stay open, unused) */
      const drop = () => { if (this.session === mine) this.session = null; };
      const mine: Promise<Session> = this.open(drop).catch((e) => { drop(); throw e; });
      this.session = mine;
    }
    return this.session;
  }

  close(): void {
    if (this.idle) { clearTimeout(this.idle); this.idle = null; }
    const s = this.session;
    this.session = null;
    s?.then((x) => x.client.end()).catch(() => {});
  }

  /* ---- SFTP as promises ---- */

  private async call<T>(fn: (sftp: SFTPWrapper, cb: (err: Error | null | undefined, v?: T) => void, client: Client) => void): Promise<T> {
    this.busy++;
    if (this.idle) { clearTimeout(this.idle); this.idle = null; }
    let lost: (() => void) | undefined; let client: Client | undefined;
    try {
      const s = await this.connect();
      client = s.client;
      return await new Promise<T>((resolve, reject) => {
        /* ssh2 drops requests on a closed connection without an answer: the call would wait forever, and every publish after it */
        lost = () => reject(new ConnectorError('CONNECT', 'Connection closed'));
        s.client.once('close', lost);
        fn(s.sftp, (err, v) => {
          if (!err) return resolve(v as T);
          const code = (err as { code?: number }).code;
          if (code === NO_SUCH_FILE) return reject(new ConnectorError('NOT_FOUND', 'Not found'));
          if (code === PERMISSION_DENIED) return reject(new ConnectorError('FORBIDDEN', 'Permission denied'));
          reject(err instanceof ConnectorError ? err : new ConnectorError('IO', err.message));
        }, s.client);
      });
    } finally {
      if (lost) client?.removeListener('close', lost);
      if (!--this.busy && this.session) {
        this.idle = setTimeout(() => this.close(), this.idleMs);
        this.idle.unref?.();
      }
    }
  }

  private realpath = (p: string) => this.call<string>((s, cb) => s.realpath(p, cb));
  private rawStat = (p: string) => this.call<{ mode: number; uid: number; gid: number; size: number; mtime: number }>((s, cb) => s.stat(p, cb));
  private readdir = (p: string) => this.call<Array<{ filename: string; attrs: { mode: number } }>>((s, cb) => s.readdir(p, cb));
  private readBuf = (p: string) => this.call<Buffer>((s, cb) => s.readFile(p, cb));
  private writeBuf = (p: string, data: Buffer, mode: number) => this.call<void>((s, cb) => s.writeFile(p, data, { mode, flag: 'wx' }, cb));
  private mkdir = (p: string) => this.call<void>((s, cb) => s.mkdir(p, { mode: 0o755 }, cb));
  private unlink = (p: string) => this.call<void>((s, cb) => s.unlink(p, cb));
  private rename = (a: string, b: string) => this.call<void>((s, cb) => s.rename(a, b, cb));

  /** Atomic overwrite (posix-rename); without the extension the target is moved away first (short time window). */
  private async replace(tmp: string, target: string): Promise<'atomic' | 'fallback'> {
    try {
      await this.call<void>((s, cb) => s.ext_openssh_rename(tmp, target, cb));
      return 'atomic';
    } catch (e) {
      if (!/does not support/i.test((e as Error).message)) throw e;
    }
    // Without posix-rename the target must be moved away first. Keep it until the new file is in place, so a failure loses nothing.
    const old = `${target}.${randomBytes(4).toString('hex')}.old`;
    let stuck: ConnectorError | null = null; // why the target is still there; not set if it did not exist
    const moved = await this.rename(target, old).then(() => true, (e: ConnectorError) => { if (e.code !== 'NOT_FOUND') stuck = e; return false; });
    try { await this.rename(tmp, target); }
    catch (e) {
      if (moved) await this.rename(old, target).catch((e2: Error) => this.log.error(`${target} is missing now, its content is in ${old}: ${e2.message}`));
      throw stuck ?? e;
    }
    if (moved) await this.unlink(old).catch(() => {});
    return 'fallback';
  }

  /* ---- Paths ---- */

  private async realRoot(dir = this.p.dir): Promise<string> {
    try { return await this.realpath(dir); }
    catch (e) { if (e instanceof ConnectorError && e.code === 'NOT_FOUND') throw new ConnectorError('NOT_FOUND', `Folder not found: ${dir}`); throw e; }
  }

  private async resolve(name: string): Promise<{ target: string; exists: boolean }> {
    if (!isConfigFileName(name)) throw new ConnectorError('BAD_NAME', `File name not allowed: ${name}`);
    return this.locate(await this.realRoot(), name);
  }

  private async locate(root: string, name: string): Promise<{ target: string; exists: boolean }> {
    const file = posix.join(root, name);
    try {
      const real = await this.realpath(file);
      const rel = posix.relative(root, real);
      if (rel.startsWith('..') || posix.isAbsolute(rel)) throw new ConnectorError('FORBIDDEN', `${name} points to a file outside the folder`);
      await this.rawStat(real); // OpenSSH answers realpath also when only the last part of the path is missing
      return { target: real, exists: true };
    } catch (e) {
      if (!(e instanceof ConnectorError && e.code === 'NOT_FOUND')) throw e;
      // A link whose target is missing here may work in homepage's container: writing would replace it
      if (await this.call<{ isSymbolicLink(): boolean }>((s, cb) => s.lstat(file, cb)).then((st) => st.isSymbolicLink(), () => false)) throw new ConnectorError('FORBIDDEN', `${name} is a link to a file that cannot be reached`);
      return { target: file, exists: false };
    }
  }

  private info(name: ConfigFileName, st: { size: number; mtime: number }, hash: string): FileInfo {
    return { name, size: st.size, mtimeMs: st.mtime * 1000, hash };
  }

  /* ---- ConfigStore ---- */

  async read(name: ConfigFileName) {
    try {
      const { target, exists } = await this.resolve(name);
      if (!exists) return null;
      const [buf, st] = await Promise.all([this.readBuf(target), this.rawStat(target)]);
      this.log.debug(`read ${name}`);
      return { info: this.info(name, st, sha256(buf)), text: textOf(name, buf) };
    } catch (e) {
      /* the server only says "Permission denied": all files are read at once, so name the one it is about */
      if (e instanceof ConnectorError && (e.code === 'FORBIDDEN' || e.code === 'IO') && !e.message.startsWith(name)) throw new ConnectorError(e.code, `${name}: ${e.message}`);
      throw e;
    }
  }

  async remove(name: ConfigFileName): Promise<boolean> {
    const { exists } = await this.resolve(name);
    if (!exists) return false;
    await this.unlink(posix.join(await this.realRoot(), name));
    this.log.debug(`deleted ${name}`);
    return true;
  }

  async write(name: ConfigFileName, text: string): Promise<FileInfo> {
    await this.writeTarget((await this.resolve(name)).target, Buffer.from(text, 'utf8'));
    this.log.debug(`wrote ${name}`);
    const r = await this.read(name);
    if (!r) throw new ConnectorError('IO', `${name} cannot be read after writing`);
    return r.info;
  }

  /** Temporary file next to the target, then rename; permissions and owner of an existing file stay */
  private async writeTarget(target: string, data: Buffer): Promise<void> {
    let mode = 0o644; let owner: { uid: number; gid: number } | null = null;
    try { const st = await this.rawStat(target); mode = st.mode & 0o7777; owner = { uid: st.uid, gid: st.gid }; }
    catch (e) { if (!(e instanceof ConnectorError && e.code === 'NOT_FOUND')) throw e; }
    const tmp = posix.join(posix.dirname(target), `.${posix.basename(target)}.${randomBytes(6).toString('hex')}.tmp`);
    try {
      await this.writeBuf(tmp, data, mode);
      let kept = await this.call<void>((s, cb) => s.chmod(tmp, mode, cb)).then(() => true, () => false);
      if (owner) {
        kept = await this.call<void>((s, cb) => s.chown(tmp, owner!.uid, owner!.gid, cb)).then(() => kept, () => false);
        if (!kept) kept = sameAccess(await this.rawStat(tmp), { mode, ...owner }); // some servers refuse the call although nothing would change
      } else kept = true;
      await this.replace(tmp, target);
      if (!kept) this.log.warn(accessLost(posix.basename(target)));
    } catch (e) {
      await this.unlink(tmp).catch(() => {});
      throw e;
    }
  }

  async readLogTail(max: number): Promise<string | null> {
    const { target, exists } = await this.locate(await this.realRoot(), HOMEPAGE_LOG);
    if (!exists) return null;
    const { size, mode } = await this.rawStat(target);
    if ((mode & S_IFMT) !== S_IFREG) return null; // opening a pipe would wait forever
    const buf = Buffer.alloc(Math.min(size, max));
    const file = await this.call<Buffer>((s, cb) => s.open(target, 'r', cb));
    try {
      let got = 0;
      while (got < buf.length) { // a server may answer with less than was asked for
        const n = await this.call<number>((s, cb) => s.read(file, buf, got, Math.min(buf.length - got, 32768), size - buf.length + got, cb));
        if (!n) break;
        got += n;
      }
      return buf.toString('utf8', 0, got);
    } finally { await this.call<void>((s, cb) => s.close(file, cb)).catch(() => {}); }
  }

  /* ---- Pictures ---- */

  async listImages(dir: string): Promise<string[]> {
    const root = await this.realRoot(dir);
    return (await this.readdir(root)).filter((e) => (e.attrs.mode & S_IFMT) === S_IFREG && isImageName(e.filename)).map((e) => e.filename).sort((a, b) => a.localeCompare(b));
  }

  async readImage(dir: string, name: string): Promise<Buffer | null> {
    const { target, exists } = await this.locate(await this.realRoot(dir), name);
    return exists ? this.readBuf(target) : null;
  }

  async writeImage(dir: string, name: string, data: Uint8Array, overwrite: boolean): Promise<boolean> {
    const { target, exists } = await this.locate(await this.realRoot(dir), name);
    if (exists && !overwrite) return false;
    await this.writeTarget(target, Buffer.from(data));
    return true;
  }

  async removeImage(dir: string, name: string): Promise<boolean> {
    const root = await this.realRoot(dir);
    if (!(await this.locate(root, name)).exists) return false;
    await this.unlink(posix.join(root, name));
    return true;
  }

  /** Creates homepage's picture folders where they are missing and makes sure this user can write there. What exists stays as it is. */
  async createImageDirs(): Promise<Record<ImageKind, string>> {
    const dirs = imageDirsFor(this.p.dir);
    const named = async <T>(dir: string, work: Promise<T>): Promise<T> => {
      try { return await work; } catch (e) { throw e instanceof ConnectorError && !['CONNECT', 'AUTH', 'HOSTKEY'].includes(e.code) ? new ConnectorError(e.code, `${dir}: ${e.message}`) : e; }
    };
    const missing: string[] = [];
    for (const dir of Object.values(dirs)) { // both before the first one is created
      const st = await named(dir, this.rawStat(dir).catch((e) => { if (e instanceof ConnectorError && e.code === 'NOT_FOUND') return null; throw e; }));
      if (!st) missing.push(dir);
      else if ((st.mode & S_IFMT) !== S_IFDIR) throw new ConnectorError('IO', `${dir} is not a folder`);
    }
    for (const dir of missing) {
      await named(dir, this.mkdir(dir));
      await this.call<void>((s, cb) => s.chmod(dir, 0o755, cb)).catch(() => {}); // a strict umask would keep homepage out
    }
    for (const dir of Object.values(dirs)) {
      const probe = posix.join(dir, `.hpe-probe-${randomBytes(4).toString('hex')}`);
      try { await named(dir, this.writeBuf(probe, Buffer.from('probe'), 0o600)); }
      finally { await this.unlink(probe).catch(() => {}); }
    }
    return dirs;
  }

  /** Runs docker as the SSH user and returns what it prints. A NAS often has docker outside the PATH of such a call. */
  private docker(args: string, timeoutMs: number): Promise<string> {
    return this.call<string>((_sftp, cb, client) => client.exec(`PATH="$PATH:/usr/local/bin:/opt/bin" docker ${args}`, (err, ch) => {
      if (err) return cb(err);
      let said = ''; const out: Buffer[] = [];
      const timer = setTimeout(() => { cb(new ConnectorError('CONNECT', 'Docker did not answer in time')); ch.close(); }, timeoutMs);
      ch.on('data', (d: Buffer) => { out.push(d); });
      ch.stderr.on('data', (d: Buffer) => { if (said.length < 300) said += d; });
      ch.on('close', (code?: number) => {
        clearTimeout(timer);
        if (code === 0) cb(null, Buffer.concat(out).toString('utf8'));
        else cb(new ConnectorError('IO', said.trim().slice(0, 300) || `docker ended with code ${code ?? '?'}`));
      });
    }));
  }

  /* `name` comes from parseContainer, so there is nothing to quote */
  async restartContainer(name: string, timeoutMs = 60_000): Promise<void> { await this.docker(`restart ${name}`, timeoutMs); }
  async inspectContainer(name: string): Promise<HomepageInfo> { return parseInspect(await this.docker(`container inspect --format '${INSPECT_FORMAT}' ${name}`, INSPECT_TIMEOUT)); }

  async test(): Promise<ConnectionTestResult> {
    const checks: ConnectionTestResult['checks'] = [];
    const push = (id: ConnectionTestResult['checks'][number]['id'], ok: boolean, detail?: string) => checks.push({ id, ok, detail });
    try {
      await this.connect();
      push('connect', true, `${this.p.host}:${this.p.port}`); push('hostkey', true, this.p.hostKey.fingerprint); push('auth', true, this.p.username);
    } catch (e) {
      const ce = e instanceof ConnectorError ? e : new ConnectorError('CONNECT', (e as Error).message);
      if (ce.code === 'HOSTKEY') { push('connect', true); push('hostkey', false, ce.message); }
      else if (ce.code === 'AUTH') { push('connect', true); push('hostkey', true); push('auth', false, ce.message); }
      else push('connect', false, ce.message);
      return { ok: false, checks, files: [] };
    }
    let root: string;
    try {
      root = await this.realRoot();
      const st = await this.rawStat(root);
      if ((st.mode & S_IFMT) !== S_IFDIR) { push('exists', false, 'not a folder'); return { ok: false, checks, files: [] }; }
      push('exists', true, root);
    } catch (e) { push('exists', false, (e as Error).message); return { ok: false, checks, files: [] }; }

    const files = await this.safeNames();
    try { await this.readdir(root); push('readable', true); } catch { push('readable', false); return { ok: false, checks, files }; }

    const probe = posix.join(root, `.hpe-probe-${randomBytes(4).toString('hex')}`);
    try { await this.writeBuf(probe, Buffer.from('probe'), 0o600); push('writable', true); }
    catch (e) { push('writable', false, (e as Error).message); return { ok: false, checks, files }; }
    try {
      const probe2 = probe + '2';
      await this.writeBuf(probe2, Buffer.from('probe2'), 0o600);
      const how = await this.replace(probe2, probe);
      push('replace', true, how);
    } catch (e) { push('replace', false, (e as Error).message); }
    finally { await this.unlink(probe).catch(() => {}); await this.unlink(probe + '2').catch(() => {}); }
    push('files', files.length > 0, String(files.length));
    return { ok: checks.every((c) => c.ok), checks, files };
  }

  /** The files that exist, readable or not */
  private async safeNames(): Promise<ConfigFileName[]> {
    const there = await Promise.all(CONFIG_FILES.map((n) => this.resolve(n).then((r) => r.exists, () => false)));
    return CONFIG_FILES.filter((_, i) => there[i]);
  }

  /** Without a path: the home directory of the SSH user. Otherwise the subfolders. What is visible is what this user may see. */
  async listDir(p: string): Promise<DirEntry[]> {
    const looks = async (dir: string) => {
      for (const n of ['services.yaml', 'settings.yaml', 'widgets.yaml']) {
        try { await this.rawStat(posix.join(dir, n)); return true; } catch { /* try the next name */ }
      }
      return false;
    };
    if (!p) { const home = await this.realpath('.'); return [{ name: home, path: home, looksLikeConfig: await looks(home) }]; }
    if (!p.startsWith('/') || p.includes('\u0000') || p.split('/').includes('..')) throw new ConnectorError('FORBIDDEN', 'Invalid path');
    const real = await this.realpath(p);
    const entries = (await this.readdir(real))
      .filter((e) => (e.attrs.mode & S_IFMT) === S_IFDIR && !e.filename.startsWith('.'))
      .sort((a, b) => a.filename.localeCompare(b.filename)).slice(0, 300);
    const out: DirEntry[] = [];
    for (let i = 0; i < entries.length; i += 10) {
      out.push(...await Promise.all(entries.slice(i, i + 10).map(async (e) => {
        const full = posix.join(real, e.filename);
        return { name: e.filename, path: full, looksLikeConfig: await looks(full) };
      })));
    }
    return out;
  }
}
