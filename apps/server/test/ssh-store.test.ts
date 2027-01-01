import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client, utils } from '../src/ssh2-compat';
import { ConnectorError } from '../src/connectors/local';
import { SshStore, probeHostKey } from '../src/connectors/ssh';
import type { SshParams } from '../src/connectors/ssh';
import { sha256 } from '../src/fsutil';
import { generateKeyPair } from '../src/keys';
import { Log } from '../src/log';
import { freePort, startSftpServer } from './helpers/sftp-server';
import type { TestSftpServer } from './helpers/sftp-server';
import { list } from './helpers/list';

let root: string; let srv: TestSftpServer; let params: SshParams; let key: { private: string; public: string };
const stores: SshStore[] = [];
const store = (over: Partial<SshParams> = {}, idleMs?: number) => { const s = new SshStore({ ...params, ...over }, 5000, idleMs); stores.push(s); return s; };

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'hpe-ssh-'));
  key = generateKeyPair();
  await mkdir(path.join(root, 'config'), { recursive: true });
  await writeFile(path.join(root, 'config', 'services.yaml'), '- A:\n');
  srv = await startSftpServer({ root, authorizedKey: key.public });
  params = { host: '127.0.0.1', port: srv.port, username: 'editor', privateKey: key.private, hostKey: srv.hostKey, dir: '/config' };
});
afterEach(async () => {
  stores.splice(0).forEach((s) => s.close());
  await srv.close();
  await rm(root, { recursive: true, force: true });
});

describe('host key', () => {
  it('probeHostKey returns algorithm and fingerprint without logging in', async () => {
    const pin = await probeHostKey('127.0.0.1', srv.port);
    expect(pin).toEqual(srv.hostKey);
    expect(pin.fingerprint).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/);
    expect(pin.algo).toBe('ssh-ed25519');
    expect(srv.authAttempts()).toBe(0);
  });

  it('reports an unreachable port as a connection error', async () => {
    await expect(probeHostKey('127.0.0.1', await freePort(), 2000)).rejects.toMatchObject({ code: 'CONNECT' });
  });

  it('with a differing fingerprint there is NO login: no credentials are sent', async () => {
    const bad = store({ hostKey: { algo: 'ssh-ed25519', fingerprint: 'SHA256:' + 'A'.repeat(43) } });
    const r = await bad.test();
    expect(r.ok).toBe(false);
    expect(r.checks.find((c) => c.id === 'hostkey')).toMatchObject({ ok: false });
    expect(r.checks.find((c) => c.id === 'auth')).toBeUndefined();
    expect(srv.authAttempts()).toBe(0);
    await expect(list(bad)).rejects.toMatchObject({ code: 'HOSTKEY' });
  });
});

describe('SshStore: log of homepage', () => {
  it('reads only the end of the file, null without one', async () => {
    const s = store();
    expect(await s.readLogTail(100)).toBeNull();
    await mkdir(path.join(root, 'config', 'logs'));
    const text = Array.from({ length: 20_000 }, (_, i) => `line ${i}`).join('\n');
    await writeFile(path.join(root, 'config', 'logs', 'homepage.log'), text);
    expect(await s.readLogTail(100_000)).toBe(text.slice(-100_000)); // more than one packet
    expect(await s.readLogTail(1_000_000)).toBe(text);
  });
});

describe('SshStore: connection', () => {
  it('logs opening, reading and closing on debug', async () => {
    const lines: string[] = [];
    const s = new SshStore(params, 5000, 50, new Log((l) => lines.push(l.slice(l.indexOf(' ') + 1)), 'debug').part('connection'));
    stores.push(s);
    await s.read('services.yaml');
    const at = `SSH connection to 127.0.0.1:${srv.port}`;
    await expect.poll(() => lines).toEqual([`debug: <connection> ${at} opened`, 'debug: <connection> read services.yaml', `debug: <connection> ${at} closed`]);
  });

  /* the delay itself does not show on every machine: over a real network a publish of nine files took 8 s instead of 0.3 s */
  it('sends small requests at once instead of waiting for the last answer to be confirmed', async () => {
    const noDelay = vi.spyOn(Client.prototype, 'setNoDelay');
    try { await store().read('services.yaml'); expect(noDelay).toHaveBeenCalledWith(true); } finally { noDelay.mockRestore(); }
  });

  it('connection test: all checks passed', async () => {
    const r = await store().test();
    expect(r.checks.map((c) => `${c.id}:${c.ok}`)).toEqual(['connect:true', 'hostkey:true', 'auth:true', 'exists:true', 'readable:true', 'writable:true', 'replace:true', 'files:true']);
    expect(r.ok).toBe(true);
    expect(r.files).toEqual(['services.yaml']);
    expect((await readdir(path.join(root, 'config'))).sort()).toEqual(['services.yaml']); // probe files cleaned up
  });

  it('a key that is not authorized is rejected', async () => {
    const other = generateKeyPair();
    const r = await store({ privateKey: other.private }).test();
    expect(r.ok).toBe(false);
    expect(r.checks.find((c) => c.id === 'hostkey')).toMatchObject({ ok: true });
    expect(r.checks.find((c) => c.id === 'auth')).toMatchObject({ ok: false });
  });

  it('unreachable machine: the connection check fails, with a reason', async () => {
    const r = await store({ port: await freePort() }).test();
    expect(r.ok).toBe(false);
    expect(r.checks[0]).toMatchObject({ id: 'connect', ok: false });
    expect(r.checks[0].detail).toMatch(/refused|connection/i);
  });

  it('a missing folder is reported', async () => {
    const r = await store({ dir: '/gibt-es-nicht' }).test();
    expect(r.ok).toBe(false);
    expect(r.checks.find((c) => c.id === 'exists')).toMatchObject({ ok: false });
  });

  it('uses one connection for several accesses and reopens after idle time', async () => {
    const s = store({}, 150);
    await list(s); await s.read('services.yaml'); await s.read('settings.yaml');
    expect(srv.connections()).toBe(1);
    await new Promise((r) => setTimeout(r, 400));
    await list(s);
    expect(srv.connections()).toBe(2);
  });
});

describe('SshStore: long transfers', () => {
  const big = Buffer.alloc(6 * 1024 * 1024, 1);
  const upload = (s: SshStore) => s.writeImage('/config', 'big.png', big, false);

  it('the idle time does not end a transfer that is under way', async () => {
    expect(await upload(store({}, 5))).toBe(true);
    expect((await stat(path.join(root, 'config', 'big.png'))).size).toBe(big.length);
  });

  it('a connection that ends during a transfer is an error, not an endless wait', async () => {
    const s = store();
    await list(s);
    const failed = expect(upload(s)).rejects.toBeInstanceOf(Error);
    /* only once the file is being written: closed earlier, the upload just opens a new connection and succeeds */
    while ((await readdir(path.join(root, 'config'))).length < 2) await new Promise((r) => setTimeout(r, 1));
    s.close();
    await failed;
    expect((await list(s)).map((f) => f.name)).toEqual(['services.yaml']);
  });
});

describe('SshStore: files', () => {
  it('when only the SFTP channel ends, the next access opens a new connection', async () => {
    await writeFile(path.join(root, 'config', 'services.yaml'), 'x');
    const s = store();
    await s.read('services.yaml');
    srv.endChannels();
    await s.read('services.yaml').catch(() => {}); // may still have gone out on the old one
    expect((await s.read('services.yaml'))?.text).toBe('x');
    expect(srv.connections()).toBe(2);
  });

  it('a file that is not UTF-8 is refused by name, the connection test still finds it', async () => {
    await writeFile(path.join(root, 'config', 'services.yaml'), Buffer.from('- B\u00fcro:\n', 'latin1'));
    await expect(store().read('services.yaml')).rejects.toMatchObject({ message: expect.stringMatching(/services\.yaml.*UTF-8/) });
    expect(await store().test()).toMatchObject({ ok: true, files: ['services.yaml'] });
  });

  it('list and read return only known files with hash', async () => {
    await writeFile(path.join(root, 'config', 'settings.yaml'), 'title: T\n');
    await writeFile(path.join(root, 'config', 'geheim.txt'), 'x');
    const s = store();
    expect((await list(s)).map((f) => f.name)).toEqual(['services.yaml', 'settings.yaml']);
    const r = await s.read('services.yaml');
    expect(r?.text).toBe('- A:\n');
    expect(r?.info.hash).toBe(sha256('- A:\n'));
    expect(await s.read('widgets.yaml')).toBeNull();
  });

  it('a link whose target is missing is an error, not a missing file', async () => {
    await symlink(path.join(root, 'config', 'gone'), path.join(root, 'config', 'widgets.yaml'), 'junction');
    await expect(store().read('widgets.yaml')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(store().write('widgets.yaml', 'x')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect((await lstat(path.join(root, 'config', 'widgets.yaml'))).isSymbolicLink()).toBe(true);
    expect(await store().read('bookmarks.yaml')).toBeNull();
  });

  it('says which file cannot be read', async () => {
    const s = store();
    (s as any).readBuf = async () => { throw new ConnectorError('FORBIDDEN', 'Permission denied'); };
    await expect(s.read('services.yaml')).rejects.toMatchObject({ code: 'FORBIDDEN', message: 'services.yaml: Permission denied' });
  });

  it('rejects foreign file names', async () => {
    const s = store();
    for (const bad of ['../x', 'geheim.txt', '/etc/passwd']) await expect(s.read(bad as never)).rejects.toMatchObject({ code: 'BAD_NAME' });
  });

  it('writes new and existing files (fallback without posix-rename) and leaves nothing behind', async () => {
    const s = store();
    const a = await s.write('services.yaml', 'neu\n');
    expect(a.hash).toBe(sha256('neu\n'));
    expect(await readFile(path.join(root, 'config', 'services.yaml'), 'utf8')).toBe('neu\n');
    await s.write('widgets.yaml', '- x:\n');
    expect(await readFile(path.join(root, 'config', 'widgets.yaml'), 'utf8')).toBe('- x:\n');
    expect((await readdir(path.join(root, 'config'))).sort()).toEqual(['services.yaml', 'widgets.yaml']);
  });

  it('with posix-rename, as OpenSSH has it, the file is replaced in one step', async () => {
    const s = store();
    await s.read('services.yaml'); // opens the session
    const calls: string[] = [];
    (s as any).rename = async () => { calls.push('fallback'); };
    (await (s as any).session).sftp.ext_openssh_rename = (from: string, to: string, cb: (e?: Error) => void) => {
      calls.push('posix'); rename(path.join(root, from), path.join(root, to)).then(() => cb(), cb);
    };
    await s.write('services.yaml', 'neu\n');
    expect(calls).toEqual(['posix']);
    expect(await readFile(path.join(root, 'config', 'services.yaml'), 'utf8')).toBe('neu\n');
    expect(await readdir(path.join(root, 'config'))).toEqual(['services.yaml']);
  });

  it('keeps the old file when the final rename fails (fallback without posix-rename)', async () => {
    const s = store();
    await s.write('services.yaml', 'alt\n');
    const rename = (s as any).rename as (a: string, b: string) => Promise<void>;
    let failed = false;
    (s as any).rename = async (a: string, b: string) => {
      if (!failed && b.endsWith('/services.yaml')) { failed = true; throw new Error('boom'); }
      return rename(a, b);
    };
    await expect(s.write('services.yaml', 'neu\n')).rejects.toThrow();
    expect(await readFile(path.join(root, 'config', 'services.yaml'), 'utf8')).toBe('alt\n');
    expect((await readdir(path.join(root, 'config'))).sort()).toEqual(['services.yaml']);
  });

  it('says where the content is when the old file cannot be put back either', async () => {
    const lines: string[] = [];
    const s = new SshStore(params, 5000, undefined, new Log((l) => lines.push(l)).part('connection'));
    stores.push(s);
    const rename = (s as any).rename as (a: string, b: string) => Promise<void>;
    (s as any).rename = async (a: string, b: string) => { if (b.endsWith('/services.yaml')) throw new Error('boom'); return rename(a, b); };
    await expect(s.write('services.yaml', 'neu\n')).rejects.toThrow('boom');
    const [left] = await readdir(path.join(root, 'config'));
    expect(left).toMatch(/\.old$/);
    expect(lines.join('\n')).toMatch(new RegExp(`error: <connection> .*services\\.yaml is missing now, its content is in .*${left}: boom`));
  });

  it('reports why the old file could not be moved away', async () => {
    const s = store();
    (s as any).rename = async (_a: string, b: string) => { throw new ConnectorError(b.endsWith('.old') ? 'FORBIDDEN' : 'IO', b.endsWith('.old') ? 'Permission denied' : 'Failure'); };
    await expect(s.write('services.yaml', 'neu\n')).rejects.toThrow('Permission denied');
  });

  it.each([[1, 1], [0, 0]])('warns only if the owner really changed (owner off by %i: %i warning)', async (off, warnings) => {
    const lines: string[] = [];
    const s = new SshStore(params, 5000, undefined, new Log((l) => lines.push(l)).part('connection'));
    stores.push(s);
    const call = (s as any).call.bind(s); const rawStat = (s as any).rawStat;
    (s as any).call = (fn: any) => (String(fn).includes('.chown(') ? Promise.reject(new Error('refused')) : call(fn));
    (s as any).rawStat = async (p: string) => { const st = await rawStat(p); return p.endsWith('.tmp') ? { ...st, uid: st.uid + off } : st; };
    await s.write('services.yaml', 'neu\n');
    expect(lines.filter((l) => l.includes('warn: <connection> services.yaml was written, but its owner'))).toHaveLength(warnings);
  });

  it('takes over the permissions of the existing file', async () => {
    if (process.platform === 'win32') return;
    const f = path.join(root, 'config', 'services.yaml');
    await (await import('node:fs/promises')).chmod(f, 0o640);
    await store().write('services.yaml', 'x');
    expect((await stat(f)).mode & 0o777).toBe(0o640);
  });

  it('umlauts and emojis are preserved', async () => {
    const s = store();
    const text = '- 🌱 Garten & Größe:\n    - Gießuhr:\n        href: http://a\n';
    await s.write('services.yaml', text);
    expect((await s.read('services.yaml'))?.text).toBe(text);
  });
});

describe('SshStore: folder picker', () => {
  it('without a path: home directory; otherwise subfolders with a hint about config folders', async () => {
    await mkdir(path.join(root, 'opt', 'homepage'), { recursive: true });
    await mkdir(path.join(root, 'opt', 'andere'), { recursive: true });
    await mkdir(path.join(root, 'opt', '.versteckt'), { recursive: true });
    await writeFile(path.join(root, 'opt', 'homepage', 'services.yaml'), 'x');
    const s = store();
    expect((await s.listDir('')).map((e) => e.path)).toEqual(['/home/editor']);
    const list = await s.listDir('/opt');
    expect(list.map((e) => `${e.name}:${e.looksLikeConfig}`)).toEqual(['andere:false', 'homepage:true']);
    expect(list[1].path).toBe('/opt/homepage');
  });

  it('refuses paths with ..', async () => {
    await expect(store().listDir('/opt/../etc')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(store().listDir('relativ')).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('SshStore.remove', () => {
  it('deletes known files and reports missing ones with false', async () => {
    const s = store();
    expect(await s.remove('services.yaml')).toBe(true);
    expect(await s.remove('services.yaml')).toBe(false);
    expect(await readdir(path.join(root, 'config'))).toEqual([]);
    await expect(s.remove('geheim.txt' as never)).rejects.toMatchObject({ code: 'BAD_NAME' });
  });
});
