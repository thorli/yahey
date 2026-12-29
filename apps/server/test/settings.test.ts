import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { utils } from '../src/ssh2-compat';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DataStore } from '../src/data-store';
import { KeyStore, generateKeyPair, publicKeyFingerprint } from '../src/keys';
import { SettingsStore, ValidationError, parseConnection, parseKeep, parseRemoteDir } from '../src/settings';

const FP = 'SHA256:' + 'A'.repeat(43);
const ssh = (over: Record<string, unknown> = {}) => ({ type: 'ssh', host: 'server.local', port: 22, username: 'homepage', dir: '/opt/homepage/config', hostKey: { algo: 'ssh-ed25519', fingerprint: FP }, ...over });
const bad = (fn: () => unknown, field: string) => { try { fn(); } catch (e) { expect(e).toBeInstanceOf(ValidationError); expect((e as ValidationError).field).toBe(field); return; } throw new Error('no rejection for ' + field); };

describe('parseConnection', () => {
  it('accepts valid SSH connections and reduces them to known fields', () => {
    const c = parseConnection({ ...ssh(), evil: 'x', password: 'geheim' });
    expect(c).toEqual({ type: 'ssh', host: 'server.local', port: 22, username: 'homepage', dir: '/opt/homepage/config', hostKey: { algo: 'ssh-ed25519', fingerprint: FP } });
  });

  it('port is optional (default 22), host may be an IP address', () => {
    expect(parseConnection(ssh({ port: undefined, host: '192.168.1.20' }))).toMatchObject({ port: 22, host: '192.168.1.20' });
    expect(parseConnection(ssh({ host: 'fe80::1' }))).toMatchObject({ host: 'fe80::1' });
  });

  it('rejects invalid input with field names', () => {
    bad(() => parseConnection(ssh({ host: 'host name' })), 'host');
    bad(() => parseConnection(ssh({ host: '-evil' })), 'host');
    bad(() => parseConnection(ssh({ host: 'a;rm -rf /' })), 'host');
    bad(() => parseConnection(ssh({ port: 0 })), 'port');
    bad(() => parseConnection(ssh({ port: 70000 })), 'port');
    bad(() => parseConnection(ssh({ port: 'abc' })), 'port');
    bad(() => parseConnection(ssh({ username: 'ro ot' })), 'username');
    bad(() => parseConnection(ssh({ username: '' })), 'username');
    bad(() => parseConnection(ssh({ hostKey: { algo: 'ssh-ed25519', fingerprint: 'MD5:abc' } })), 'hostKey');
    bad(() => parseConnection({ type: 'ftp' }), 'type');
    bad(() => parseConnection(null), 'connection');
  });

  it('optionally requires a confirmed fingerprint', () => {
    expect(() => parseConnection(ssh({ hostKey: null }))).not.toThrow();
    bad(() => parseConnection(ssh({ hostKey: null }), { requireHostKey: true }), 'hostKey');
    bad(() => parseConnection({ ...ssh(), hostKey: undefined }, { requireHostKey: true }), 'hostKey');
  });

  it('a local connection needs a folder', () => {
    expect(parseConnection({ type: 'local', dir: '/config', extra: 1 })).toEqual({ type: 'local', dir: '/config' });
    bad(() => parseConnection({ type: 'local', dir: '' }), 'dir');
    bad(() => parseConnection({ type: 'local' }), 'dir');
  });
});

describe('parseRemoteDir', () => {
  it('normalizes and rejects unsafe paths', () => {
    expect(parseRemoteDir('/opt//homepage/')).toBe('/opt/homepage');
    expect(parseRemoteDir('/')).toBe('/');
    expect(parseRemoteDir(' /srv/config ')).toBe('/srv/config');
    bad(() => parseRemoteDir('relativ/pfad'), 'dir');
    bad(() => parseRemoteDir('/opt/../etc'), 'dir');
    bad(() => parseRemoteDir('/opt/\u0000x'), 'dir');
    bad(() => parseRemoteDir('/' + 'a'.repeat(1100)), 'dir');
    bad(() => parseRemoteDir(42), 'dir');
  });
});

describe('parseKeep', () => {
  it('allows whole numbers from 1 to 50', () => {
    expect(parseKeep(5)).toBe(5); expect(parseKeep('12')).toBe(12);
    for (const v of [0, 51, -1, 2.5, 'x', null, undefined]) bad(() => parseKeep(v), 'keep');
  });
});

describe('SettingsStore and KeyStore', () => {
  let dir: string; let data: DataStore;
  beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'hpe-set-')); data = new DataStore(dir); await data.init(); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('returns defaults and saves changes permanently', async () => {
    const s = new SettingsStore(data);
    expect(await s.load()).toEqual({ connection: null, backups: { keep: 5 }, setupComplete: false, dashboardUrl: '', imageDirs: { icons: '', images: '' }, log: {}, container: '', restartNeeded: false, homepageStart: '' });
    await s.save({ connection: parseConnection(ssh()), backups: { keep: 8 }, setupComplete: true, dashboardUrl: '', imageDirs: { icons: '', images: '' }, log: {}, container: '', restartNeeded: false, homepageStart: '' });
    const again = await new SettingsStore(data).load();
    expect(again).toMatchObject({ backups: { keep: 8 }, setupComplete: true, connection: { type: 'ssh', host: 'server.local' } });
  });

  it('ignores damaged entries in the file instead of crashing', async () => {
    await data.writeJson('settings.json', { connection: { type: 'ssh', host: 'bad host' }, backups: { keep: 999 }, setupComplete: 'ja', dashboardUrl: 'javascript:alert(1)', imageDirs: 5, container: '; reboot' });
    expect(await new SettingsStore(data).load()).toEqual({ connection: null, backups: { keep: 5 }, setupComplete: false, dashboardUrl: '', imageDirs: { icons: '', images: '' }, log: {}, container: '', restartNeeded: false, homepageStart: '' });
  });

  it('get returns a copy', async () => {
    const s = new SettingsStore(data); await s.load();
    s.get().backups.keep = 40;
    expect(s.get().backups.keep).toBe(5);
  });

  it('generates an ed25519 pair once and keeps it', async () => {
    const k = new KeyStore(data);
    expect(await k.publicKey()).toBeNull();
    const a = await k.ensure();
    expect(a.created).toBe(true);
    expect(a.publicKey).toMatch(/^ssh-ed25519 AAAA[A-Za-z0-9+/=]+ homepage-editor$/);
    expect(a.fingerprint).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/);
    expect(a.fingerprint).toBe(publicKeyFingerprint(a.publicKey));
    const b = await k.ensure();
    expect(b).toMatchObject({ created: false, publicKey: a.publicKey });
    const c = await k.ensure(true);
    expect(c.created).toBe(true);
    expect(c.publicKey).not.toBe(a.publicKey);
  });

  it('private and public key match and are readable by ssh2', async () => {
    const k = new KeyStore(data);
    const { publicKey } = await k.ensure();
    const priv = utils.parseKey((await k.privateKey())!);
    const pub = utils.parseKey(publicKey);
    expect(priv).not.toBeInstanceOf(Error);
    expect(Buffer.from((priv as { getPublicSSH(): Buffer }).getPublicSSH()).equals(Buffer.from((pub as { getPublicSSH(): Buffer }).getPublicSSH()))).toBe(true);
  });

  it('generated key pairs are always readable (ssh2 occasionally delivers broken ones)', () => {
    for (let i = 0; i < 1500; i++) {
      const p = generateKeyPair();
      expect(utils.parseKey(p.public)).not.toBeInstanceOf(Error);
      expect(utils.parseKey(p.private)).not.toBeInstanceOf(Error);
    }
  });

  it('the private key is readable only by the server user', async () => {
    if (process.platform === 'win32') return;
    await new KeyStore(data).ensure();
    expect((await stat(path.join(dir, 'keys', 'id_ed25519'))).mode & 0o777).toBe(0o600);
  });
});
