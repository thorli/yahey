import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { authed, get, json, make, post, put, setup, useTempEnv } from './helpers/app';
import { startSftpServer } from './helpers/sftp-server';
import type { TestSftpServer } from './helpers/sftp-server';
import { list } from './helpers/list';

const env = useTempEnv();
let srv: TestSftpServer | null = null;
afterEach(async () => { await srv?.close(); srv = null; });

/** SSH peer with config folder /config and the editor's authorized key */
async function withSsh(app: Awaited<ReturnType<typeof make>>['app'], s: Awaited<ReturnType<typeof setup>>, readOnly?: string[], onMode?: (path: string, mode: number) => void) {
  const root = path.join(env.dir, 'remote');
  await mkdir(path.join(root, 'config'), { recursive: true });
  await writeFile(path.join(root, 'config', 'services.yaml'), '- Remote:\n');
  await writeFile(path.join(root, 'config', 'settings.yaml'), 'title: Remote\n');
  const k = json(await post(app, '/api/connection/keypair', {}, authed(s)));
  srv = await startSftpServer({ root, authorizedKey: k.publicKey, readOnly, onMode });
  const conn = { type: 'ssh', host: '127.0.0.1', port: srv.port, username: 'editor', dir: '/config', hostKey: srv.hostKey };
  return { root, conn, publicKey: k.publicKey as string };
}

describe('access protection of the new routes', () => {
  it('everything requires login, changes additionally the CSRF token', async () => {
    const { app } = await make(env);
    for (const [m, u] of [['GET', '/api/settings'], ['PUT', '/api/settings'], ['POST', '/api/connection/keypair'], ['POST', '/api/connection/hostkey'], ['POST', '/api/connection/test'], ['POST', '/api/connection/browse'], ['POST', '/api/connection/image-dirs']] as const) {
      expect((await app.inject({ method: m, url: u, payload: m === 'GET' ? undefined : {} })).statusCode, `${m} ${u}`).toBe(401);
    }
    const s = await setup(app);
    const noCsrf = await app.inject({ method: 'PUT', url: '/api/settings', payload: { backups: { keep: 7 } }, headers: { cookie: s.cookie } });
    expect(noCsrf.statusCode).toBe(403);
  });
});

describe('settings', () => {
  it('another folder removes the draft made for the old one, the same folder keeps it', async () => {
    const { app } = await make(env);
    const s = await setup(app);
    const other = path.join(env.dir, 'other'); await mkdir(other);
    await put(app, '/api/draft', { cfg: { a: 1 }, baseHashes: {} }, authed(s));
    const connect = async (dir: string) => { expect((await put(app, '/api/settings', { connection: { type: 'local', dir } }, authed(s))).statusCode).toBe(200); return json(await get(app, '/api/draft', s)).draft; };
    expect(await connect(env.cfgDir)).toMatchObject({ cfg: { a: 1 } });
    expect(await connect(other)).toBeNull();
  });

  it('settings that could not be written do not apply, two changes at once both do', async () => {
    const { app, data, connections } = await make(env);
    const s = await setup(app);
    const write = data.writeJson.bind(data);
    data.writeJson = async () => { throw new Error('disk full'); };
    expect((await put(app, '/api/settings', { backups: { keep: 9 } }, authed(s))).statusCode).toBe(500);
    expect(connections.settings.get().backups.keep).toBe(5);
    data.writeJson = write;
    await Promise.all([connections.settings.save({ backups: { keep: 9 } }), connections.settings.save({ dashboardUrl: 'http://nas:3000' })]);
    expect(connections.settings.get()).toMatchObject({ backups: { keep: 9 }, dashboardUrl: 'http://nas:3000' });
  });

  it('at the start: connection from the environment, wizard not completed, 5 backups, no key', async () => {
    const { app } = await make(env);
    const s = await setup(app);
    const r = json(await get(app, '/api/settings', s));
    expect(r).toMatchObject({ connection: { type: 'local', fromEnvironment: true }, backups: { keep: 5 }, setupComplete: false, publicKey: null, env: { localAvailable: true } });
  });

  it('saves the backup count and checks the range', async () => {
    const { app } = await make(env);
    const s = await setup(app);
    expect(json(await put(app, '/api/settings', { backups: { keep: 9 } }, authed(s))).backups.keep).toBe(9);
    expect(json(await put(app, '/api/settings', { dashboardUrl: ' http://10.0.0.5:3000 ' }, authed(s))).dashboardUrl).toBe('http://10.0.0.5:3000');
    for (const dashboardUrl of ['javascript:alert(1)', 'nas:3000']) expect((await put(app, '/api/settings', { dashboardUrl }, authed(s))).statusCode, dashboardUrl).toBe(400);
    for (const keep of [0, 51, 2.5]) expect((await put(app, '/api/settings', { backups: { keep } }, authed(s))).statusCode, String(keep)).toBe(400);
    expect(json(await get(app, '/api/settings', s)).backups.keep).toBe(9);
  });

  it('rejects unknown fields', async () => {
    const { app } = await make(env);
    const s = await setup(app);
    expect((await put(app, '/api/settings', { backups: { keep: 5 }, admin: true }, authed(s))).statusCode).toBe(400);
  });

  it('local connection: only within the allowed areas', async () => {
    const { app } = await make(env);
    const s = await setup(app);
    const ok = await put(app, '/api/settings', { connection: { type: 'local', dir: env.cfgDir }, setupComplete: true }, authed(s));
    expect(ok.statusCode).toBe(200);
    expect(json(ok)).toMatchObject({ setupComplete: true, connection: { type: 'local', dir: expect.stringContaining('config') } });
    const out = await put(app, '/api/settings', { connection: { type: 'local', dir: path.dirname(env.dir) } }, authed(s));
    expect(out.statusCode).toBe(400);
    expect(json(out)).toMatchObject({ error: 'validation', field: 'dir' });
  });

  it('local connection without allowed areas is rejected', async () => {
    const { app } = await make(env, { browseRoots: [] });
    const s = await setup(app);
    const r = await put(app, '/api/settings', { connection: { type: 'local', dir: env.cfgDir } }, authed(s));
    expect(r.statusCode).toBe(400);
    expect(json((await get(app, '/api/settings', s))).env.localAvailable).toBe(false);
  });

  it('a server without a mounted folder does not offer local files', async () => {
    const { app } = await make(env, { browseRoots: [path.join(env.dir, 'not-mounted')] });
    expect(json((await get(app, '/api/settings', await setup(app)))).env.localAvailable).toBe(false);
  });

  it('saves only connections that pass the test', async () => {
    const { app } = await make(env);
    const s = await setup(app);
    const r = await put(app, '/api/settings', { connection: { type: 'local', dir: path.join(env.dir, 'gibt-es-nicht') } }, authed(s));
    expect(r.statusCode).toBe(422);
    expect(json(r)).toMatchObject({ error: 'connection-test-failed' });
    expect(json(r).checks[0]).toMatchObject({ id: 'exists', ok: false });
    expect(json(await get(app, '/api/settings', s)).connection.fromEnvironment).toBe(true); // unchanged
  });
});

describe('SSH key', () => {
  it('creates a pair, outputs only the public line and keeps it', async () => {
    const { app } = await make(env);
    const s = await setup(app);
    expect(json(await get(app, '/api/settings', s))).toMatchObject({ publicKey: null, keyFingerprint: null });
    const a = json(await post(app, '/api/connection/keypair', {}, authed(s)));
    expect(a).toMatchObject({ created: true, publicKey: expect.stringMatching(/^ssh-ed25519 /), fingerprint: expect.stringMatching(/^SHA256:/) });
    const b = json(await post(app, '/api/connection/keypair', {}, authed(s)));
    expect(b).toMatchObject({ created: false, publicKey: a.publicKey });
    const c = json(await post(app, '/api/connection/keypair', { regenerate: true }, authed(s)));
    expect(c.publicKey).not.toBe(a.publicKey);
  });

  it('the private key appears in no response', async () => {
    const { app } = await make(env);
    const s = await setup(app);
    const created = await post(app, '/api/connection/keypair', {}, authed(s));
    expect(Object.keys(json(created)).sort()).toEqual(['created', 'fingerprint', 'publicKey']);
    expect((await get(app, '/api/settings', s)).body).not.toMatch(/PRIVATE KEY|OPENSSH PRIVATE/);
  });
});

describe('SSH connection via the API', () => {
  it('query host key: fingerprint, without attempting a login', async () => {
    const { app } = await make(env);
    const s = await setup(app);
    const { conn } = await withSsh(app, s);
    const r = json(await post(app, '/api/connection/hostkey', { host: '127.0.0.1', port: conn.port }, authed(s)));
    expect(r).toEqual(srv!.hostKey);
    expect(srv!.authAttempts()).toBe(0);
  });

  it('host key: invalid address 400, unreachable port 502', async () => {
    const { app } = await make(env);
    const s = await setup(app);
    expect((await post(app, '/api/connection/hostkey', { host: 'a b' }, authed(s))).statusCode).toBe(400);
    const closed = await post(app, '/api/connection/hostkey', { host: '127.0.0.1', port: 1 }, authed(s));
    expect(closed.statusCode).toBe(502);
    expect(json(closed).error).toBe('connect');
  });

  it('connection test of a candidate connection without saving it', async () => {
    const { app } = await make(env);
    const s = await setup(app);
    const { conn } = await withSsh(app, s);
    const r = json(await post(app, '/api/connection/test', { connection: conn }, authed(s)));
    expect(r).toMatchObject({ ok: true, files: ['services.yaml', 'settings.yaml'] });
    expect(json(await get(app, '/api/settings', s)).connection.type).toBe('local');
  });

  it('wrong fingerprint: the test fails and no credentials are sent', async () => {
    const { app } = await make(env);
    const s = await setup(app);
    const { conn } = await withSsh(app, s);
    const r = json(await post(app, '/api/connection/test', { connection: { ...conn, hostKey: { algo: 'ssh-ed25519', fingerprint: 'SHA256:' + 'B'.repeat(43) } } }, authed(s)));
    expect(r.ok).toBe(false);
    expect(r.checks.find((c: { id: string }) => c.id === 'hostkey').ok).toBe(false);
    expect(srv!.authAttempts()).toBe(0);
  });

  it('without a confirmed fingerprint no connection is made at all', async () => {
    const { app } = await make(env);
    const s = await setup(app);
    const { conn } = await withSsh(app, s);
    const r = await post(app, '/api/connection/test', { connection: { ...conn, hostKey: null } }, authed(s));
    expect(r.statusCode).toBe(400);
    expect(json(r)).toMatchObject({ field: 'hostKey' });
    expect(srv!.connections()).toBe(0);
  });

  it('without a generated key: a hint instead of a connection', async () => {
    const { app } = await make(env);
    const s = await setup(app);
    const r = await post(app, '/api/connection/test', { connection: { type: 'ssh', host: '127.0.0.1', port: 22, username: 'x', dir: '/c', hostKey: { algo: 'ssh-ed25519', fingerprint: 'SHA256:' + 'C'.repeat(43) } } }, authed(s));
    expect(json(r)).toMatchObject({ error: 'validation', field: 'key' });
  });

  it('folder picker on the remote machine', async () => {
    const { app } = await make(env);
    const s = await setup(app);
    const { conn, root } = await withSsh(app, s);
    await mkdir(path.join(root, 'opt', 'homepage'), { recursive: true });
    await writeFile(path.join(root, 'opt', 'homepage', 'services.yaml'), 'x');
    const home = json(await post(app, '/api/connection/browse', { connection: conn, path: '' }, authed(s)));
    expect(home.entries[0].path).toBe('/home/editor');
    const opt = json(await post(app, '/api/connection/browse', { connection: conn, path: '/opt' }, authed(s)));
    expect(opt.entries).toEqual([{ name: 'homepage', path: '/opt/homepage', looksLikeConfig: true }]);
    expect((await post(app, '/api/connection/browse', { connection: conn, path: '/opt/../etc' }, authed(s))).statusCode).toBe(403);
  });

  it('saving activates the SSH connection: /api/config then reads from the target machine and survives a restart', async () => {
    const a = await make(env);
    const s = await setup(a.app);
    const { conn } = await withSsh(a.app, s);
    const saved = await put(a.app, '/api/settings', { connection: conn, backups: { keep: 7 }, setupComplete: true }, authed(s));
    expect(saved.statusCode).toBe(200);
    expect(json(saved)).toMatchObject({ connection: { type: 'ssh', host: '127.0.0.1' }, backups: { keep: 7 }, setupComplete: true });
    const cfg = json(await get(a.app, '/api/config', s));
    expect(cfg.files.map((f: { name: string; text: string }) => `${f.name}:${f.text.trim()}`)).toEqual(['services.yaml:- Remote:', 'settings.yaml:title: Remote']);

    // Restart: new manager with the same data
    const { ConnectionManager } = await import('../src/connection');
    const { SettingsStore } = await import('../src/settings');
    const { KeyStore } = await import('../src/keys');
    const again = new ConnectionManager(a.cfg, new SettingsStore(a.data), new KeyStore(a.data));
    await again.init();
    const files = await list(again.store()!);
    expect(files.map((f) => f.name)).toEqual(['services.yaml', 'settings.yaml']);
    again.close();
  });

  it('new host key after a reinstall: the saved connection aborts until it is confirmed', async () => {
    const a = await make(env);
    const s = await setup(a.app);
    const { conn, root, publicKey } = await withSsh(a.app, s);
    await put(a.app, '/api/settings', { connection: conn, setupComplete: true }, authed(s));
    await srv!.close();
    srv = await startSftpServer({ root, authorizedKey: publicKey }); // same folder, new host key
    const { ConnectionManager } = await import('../src/connection');
    const { SettingsStore } = await import('../src/settings');
    const { KeyStore } = await import('../src/keys');
    // write the new server's port number into the saved connection
    await a.data.writeJson('settings.json', { connection: { ...conn, port: srv.port }, backups: { keep: 5 }, setupComplete: true });
    const again = new ConnectionManager(a.cfg, new SettingsStore(a.data), new KeyStore(a.data));
    await again.init();
    await expect(list(again.store()!)).rejects.toMatchObject({ code: 'HOSTKEY' });
    expect(srv.authAttempts()).toBe(0);
    again.close();
  });

  it('an SSH connection with a failed test is not saved (422 with check results)', async () => {
    const { app } = await make(env);
    const s = await setup(app);
    const { conn } = await withSsh(app, s);
    const r = await put(app, '/api/settings', { connection: { ...conn, dir: '/gibt-es-nicht' }, setupComplete: true }, authed(s));
    expect(r.statusCode).toBe(422);
    expect(json(r).checks.find((c: { id: string }) => c.id === 'exists').ok).toBe(false);
    expect(json(await get(app, '/api/settings', s)).setupComplete).toBe(false);
  });
});

describe('picture folders', () => {
  const dirs = { icons: '/opt/homepage/icons', images: '/opt/homepage/images' };
  /** homepage under /opt/homepage on the SSH machine; `create` is the button in the assistant */
  async function homepage(readOnly?: string[], onMode?: (path: string, mode: number) => void) {
    const { app } = await make(env);
    const s = await setup(app);
    const { root, conn } = await withSsh(app, s, readOnly, onMode);
    const home = path.join(root, 'opt', 'homepage'); await mkdir(path.join(home, 'config'), { recursive: true });
    const connection = { ...conn, dir: '/opt/homepage/config' };
    return { app, s, home, connection, create: () => post(app, '/api/connection/image-dirs', { connection }, authed(s)) };
  }

  it('creates them over SSH next to config, a second time changes nothing', async () => {
    const { home, create } = await homepage();
    expect(json(await create())).toEqual({ dirs });
    await writeFile(path.join(home, 'icons', 'a.png'), 'x');
    expect(json(await create())).toEqual({ dirs });
    expect(await readdir(path.join(home, 'icons'))).toEqual(['a.png']); // no probe left behind
    expect(await readdir(path.join(home, 'images'))).toEqual([]);
  });

  it('homepage can read a new folder whatever the umask is; one that was there keeps its mode', async () => {
    const modes: Array<[string, number]> = [];
    const { home, create } = await homepage(undefined, (p, m) => modes.push([p, m]));
    await mkdir(path.join(home, 'images'));
    expect((await create()).statusCode).toBe(200);
    expect(modes).toEqual([['/opt/homepage/icons', 0o755]]);
  });

  it('a file in the way is an error and stays, nothing is created', async () => {
    const { home, create } = await homepage();
    await writeFile(path.join(home, 'images'), 'mine');
    const r = await create();
    expect(r.statusCode).toBe(500); expect(json(r).message).toContain('/opt/homepage/images');
    expect(await readFile(path.join(home, 'images'), 'utf8')).toBe('mine');
    expect((await readdir(home)).sort()).toEqual(['config', 'images']);
  });

  it('without write access: 403, for a missing folder and for one that is there', async () => {
    const missing = await homepage(['/opt/homepage']);
    const r = await missing.create();
    expect(r.statusCode).toBe(403); expect(json(r)).toMatchObject({ error: 'forbidden' }); expect(json(r).message).toContain('/opt/homepage/icons');
    await srv?.close();
    const { app, s, home, connection } = missing;
    await mkdir(path.join(home, 'icons')); await mkdir(path.join(home, 'images'));
    const k = json(await post(app, '/api/connection/keypair', {}, authed(s)));
    srv = await startSftpServer({ root: path.join(env.dir, 'remote'), authorizedKey: k.publicKey, readOnly: ['/opt/homepage/images'] });
    const again = await post(app, '/api/connection/image-dirs', { connection: { ...connection, port: srv.port, hostKey: srv.hostKey } }, authed(s));
    expect(again.statusCode).toBe(403); expect(json(again).message).toContain('/opt/homepage/images');
    expect(await readdir(path.join(home, 'icons'))).toEqual([]);
  });

  it('only for SSH, and the browser cannot name a path', async () => {
    const { app, s, connection } = await homepage();
    expect((await post(app, '/api/connection/image-dirs', { connection: { type: 'local', dir: env.cfgDir } }, authed(s))).statusCode).toBe(400);
    expect((await post(app, '/api/connection/image-dirs', {}, authed(s))).statusCode).toBe(400);
    expect((await post(app, '/api/connection/image-dirs', { connection, path: '/etc' }, authed(s))).statusCode).toBe(400);
  });

  it('settings name the mounted ones; the host paths are unknown outside a container', async () => {
    const icons = path.join(env.dir, 'icons'), images = path.join(env.dir, 'images'); await mkdir(icons);
    const { app } = await make(env, { browseRoots: [env.cfgDir, icons, images] });
    const view = json(await get(app, '/api/settings', await setup(app))).env.images;
    expect(view).toEqual({ found: { icons, images: '' }, host: null });
  });
});
