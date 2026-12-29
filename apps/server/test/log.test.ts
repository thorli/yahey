import { mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FetchLike } from '../src/catalog-update';
import { buildApp } from '../src/app';
import { serverConfigFromEnv } from '../src/config';
import { ConnectionManager } from '../src/connection';
import { ConnectorError } from '../src/connectors/local';
import { maskSecrets, parseHomepageLog } from '../src/homepage-log';
import { KeyStore } from '../src/keys';
import { Log, formatLine } from '../src/log';
import type { LogLevel } from '../src/log';
import { SettingsStore } from '../src/settings';
import { PW, authed, get, json, make, post, put, setup, useTempEnv } from './helpers/app';

const env = useTempEnv();
/** without the time, it differs on every run */
const short = (lines: string[]) => lines.map((l) => l.replace(/^\[[^\]]+\] /, ''));
async function start(logLevel: LogLevel = 'info', fetch?: FetchLike) {
  const lines: string[] = [];
  const m = await make(env, { logLevel }, { lines, fetch });
  const s = await setup(m.app);
  lines.length = 0;
  return { ...m, s, lines };
}
const hashOf = async (app: any, s: any, name = 'services.yaml') => json(await get(app, '/api/config', s)).files.find((f: any) => f.name === name).hash;

describe('Log', () => {
  it('writes time, level, part and text like homepage', () => {
    expect(formatLine('info', 'publish', 'hello', new Date(0))).toBe('[1970-01-01T00:00:00.000Z] info: <publish> hello');
  });

  it.each([['error', 1], ['warn', 2], ['info', 3], ['debug', 4]] as const)('level %s lets %i of the four through', (level, n) => {
    const lines: string[] = [];
    const l = new Log((x) => lines.push(x), level).part('auth');
    l.error('a'); l.warn('b'); l.info('c'); l.debug('d');
    expect(lines).toHaveLength(n);
  });

  it('keeps foreign line breaks within the entry and indents a stack', () => {
    const lines: string[] = [];
    const l = new Log((x) => lines.push(x)).part('http');
    l.info('GET /x\r\n[2026-01-01T00:00:00.000Z] info: <auth> signed in');
    expect(lines[0]).not.toMatch(/[\r\n]/);
    l.error({ err: new Error('one\n[2026] fake'), req: { secret: 1 } }, 'broken');
    const [first, ...rest] = lines[1].split('\n');
    expect(first).toMatch(/error: <http> broken: one \[2026\] fake$/);
    expect(rest.length).toBeGreaterThan(0);
    for (const r of rest) expect(r).toMatch(/^ {4}at /);
  });

  it('takes a bare error', () => {
    const lines: string[] = [];
    new Log((x) => lines.push(x)).part('http').warn(new Error('disk full'));
    expect(lines[0]).toContain('warn: <http> disk full');
  });
});

describe('HPE_LOG_LEVEL', () => {
  const level = (v?: string) => serverConfigFromEnv({ HPE_LOG_LEVEL: v }, '/work').logLevel;
  it('is info by default and when left empty, upper case and spaces do not matter', () => {
    expect([level(), level(''), level(' Debug '), level('error')]).toEqual(['info', 'info', 'debug', 'error']);
  });
  it('refuses anything else and names the levels', () => {
    expect(() => level('verbose')).toThrow('Invalid HPE_LOG_LEVEL: verbose. Allowed: error, warn, info, debug');
  });
});

describe('what is logged', () => {
  it('requests: only on debug, one line each, also after the level was changed while running', async () => {
    const { app, lines, log } = await start();
    await app.inject('/'); await app.inject('/api/config');
    expect(lines).toEqual([]);
    log.choose({ level: 'debug' });
    await app.inject('/api/config');
    expect(short(lines)).toEqual([expect.stringMatching(/^debug: <http> GET \/api\/config 401 from 127\.0\.0\.1, \d+ ms$/)]);
  });

  it('account: created, signed in, wrong password, blocked, foreign site, token, changed, signed out', async () => {
    const lines: string[] = [];
    const { app } = await make(env, {}, { lines });
    const s = await setup(app);
    await post(app, '/api/login', { username: 'admin', password: PW });
    await post(app, '/api/login', { username: 'admin', password: 'wrong' });
    await post(app, '/api/login', { username: 'admin', password: PW }, { 'sec-fetch-site': 'cross-site' });
    await post(app, '/api/login', { username: 'admin', password: PW }, { origin: 'http://evil.example' });
    await post(app, '/api/logout', {}, { cookie: s.cookie });
    await post(app, '/api/logout', {}, authed(s));
    expect(short(lines)).toEqual([
      'info: <auth> account created: admin from 127.0.0.1',
      'info: <auth> signed in: admin from 127.0.0.1',
      'warn: <auth> wrong name or password from 127.0.0.1',
      'warn: <auth> request from a foreign site refused: POST /api/login from 127.0.0.1',
      'warn: <auth> request from a foreign site refused: POST /api/login from 127.0.0.1',
      'warn: <auth> request without a valid security token refused: POST /api/logout from 127.0.0.1',
      'info: <auth> signed out: admin from 127.0.0.1',
    ]);
    lines.length = 0;
    for (let i = 0; i < 12; i++) await post(app, '/api/login', { username: 'admin', password: 'wrong' });
    expect(short(lines).at(-1)).toMatch(/^warn: <auth> too many attempts, blocked for \d+ s: 127\.0\.0\.1$/);
  });

  it('publishing: what was written, a conflict, and one line when it fails', async () => {
    const { app, s, lines, data } = await start();
    const send = (gen: string, baseHash: string) => post(app, '/api/publish', { files: { 'services.yaml': { gen } }, baseHashes: { 'services.yaml': baseHash } }, authed(s));
    const h = await hashOf(app, s);
    expect((await send('- B: []\n', h)).statusCode).toBe(200);
    expect((await send('- C: []\n', h)).statusCode).toBe(409);
    expect(short(lines)).toEqual([
      expect.stringMatching(/^info: <publish> published services\.yaml, backup \d{8}-\d{6}-\d{3}$/),
      'warn: <publish> publishing stopped, changed outside the editor: services.yaml',
    ]);
    lines.length = 0;
    data.writeText = async () => { throw new Error('ENOSPC'); }; // no backup possible
    expect((await send('- D: []\n', await hashOf(app, s))).statusCode).toBe(500);
    expect(lines).toHaveLength(1);
    expect(short(lines)[0]).toMatch(/^error: <publish> publishing failed: ENOSPC\n/);
  });

  it('publishing: a file that is refused does not end up in the log with its content', async () => {
    const { app, s, lines } = await start('debug');
    const r = await post(app, '/api/publish', { files: { 'services.yaml': { gen: '', text: '- A: [geheimer-schluessel' } }, baseHashes: { 'services.yaml': await hashOf(app, s) } }, authed(s));
    expect(r.statusCode).toBe(400);
    expect(lines.join('\n')).not.toContain('geheimer-schluessel');
  });

  it('publishing: names the reason when the folder is gone before anything was written', async () => {
    const { app, s, lines } = await start();
    const h = await hashOf(app, s);
    await rm(env.cfgDir, { recursive: true });
    await post(app, '/api/publish', { files: { 'services.yaml': { gen: '- B: []\n' } }, baseHashes: { 'services.yaml': h } }, authed(s));
    expect(short(lines)).toEqual([expect.stringMatching(/^error: <publish> publishing failed: Folder not found/)]);
  });

  it('errors about damaged files do not quote their content', async () => {
    const { app, s, lines, data } = await start('debug');
    await data.writeText('draft.json', '{"cfg": geheimer-schluessel}');
    expect((await get(app, '/api/draft', s)).statusCode).toBe(500);
    expect(short(lines).some((l) => l.startsWith('error: <http> unexpected error at GET /api/draft'))).toBe(true);
    await writeFile(path.join(env.cfgDir, 'services.yaml'), '- A: [geheimer-schluessel\n- "B: }');
    await post(app, '/api/publish', { files: { 'services.yaml': { gen: '- B: []\n', base: '- A:\n' } }, baseHashes: { 'services.yaml': await hashOf(app, s) } }, authed(s));
    expect(lines.join('\n')).not.toContain('geheimer');
  });

  it('a folder or file that cannot be used: the reason on debug, once', async () => {
    const { app, s, lines } = await start('debug');
    await put(app, '/api/settings', { imageDirs: { icons: env.dir, images: '' } }, authed(s));
    lines.length = 0;
    await rm(env.cfgDir, { recursive: true });
    await get(app, '/api/config', s);
    expect(short(lines).filter((l) => l.includes('Folder not found'))).toEqual([expect.stringMatching(/^debug: <connection> GET \/api\/config: Folder not found/)]);
    lines.length = 0;
    await post(app, '/api/backups', {}, authed(s));
    expect(short(lines).filter((l) => l.includes('Folder not found'))).toEqual([expect.stringMatching(/^error: <publish> backup failed: Folder not found/)]);
  });

  it('account: names only what was changed', async () => {
    const { app, s, lines } = await start();
    await post(app, '/api/account', { currentPassword: PW, newUsername: 'admin', newPassword: 'Ein ganz neues Passwort' }, authed(s));
    expect(short(lines)).toEqual(['info: <auth> account changed (password): admin from 127.0.0.1']);
  });

  it('backups: created, restored, deleted', async () => {
    const { app, s, lines } = await start();
    const { id } = json(await post(app, '/api/backups', {}, authed(s))).backup;
    await writeFile(path.join(env.cfgDir, 'services.yaml'), '- Other:\n');
    await post(app, `/api/backups/${id}/restore`, {}, authed(s));
    await app.inject({ method: 'DELETE', url: `/api/backups/${id}`, headers: authed(s) });
    expect(short(lines)).toEqual([
      `info: <publish> backup ${id} created`,
      expect.stringMatching(new RegExp(`^info: <publish> backup ${id} restored, written: services\\.yaml, deleted: none, backup before: `)),
      `info: <publish> backup ${id} deleted`,
    ]);
  });

  it('connection: an outage is one line however often the page asks, and one more when it is over', async () => {
    const { app, s, lines, connections } = await start();
    const st = connections.store()!; const read = st.read.bind(st);
    const poll = async () => { for (let i = 0; i < 3; i++) await get(app, '/api/connection/status', s); };
    await poll();
    expect(lines).toEqual([]);
    st.read = async () => { throw new ConnectorError('CONNECT', 'Host unreachable'); }; await poll();
    st.read = read; await poll();
    st.read = async () => { throw new ConnectorError('HOSTKEY', 'The host key has changed.'); }; await poll();
    expect(short(lines)).toEqual([
      'warn: <connection> config folder unreachable: Host unreachable',
      'info: <connection> config folder reachable again',
      'error: <connection> The host key has changed.',
    ]);
  });

  it('connection: a new folder and a new key pair', async () => {
    const { app, s, lines } = await start();
    await put(app, '/api/settings', { connection: { type: 'local', dir: env.cfgDir } }, authed(s));
    await post(app, '/api/connection/keypair', {}, authed(s));
    await post(app, '/api/connection/keypair', {}, authed(s)); // already there
    expect(short(lines)).toEqual([expect.stringMatching(/^info: <connection> connection set to /), expect.stringMatching(/^info: <connection> new SSH key pair: SHA256:/)]);
  });

  it.each([
    ['is not valid', { type: 'ssh', host: 'bad host' }],
    ['lies outside the allowed folders', { type: 'local', dir: path.parse(process.cwd()).root }],
  ])('connection: a saved one that %s is reported at the start', async (_what, connection) => {
    const { cfg, data } = await start();
    await data.writeJson('settings.json', { connection });
    const lines: string[] = [];
    await new ConnectionManager(cfg, new SettingsStore(data), new KeyStore(data), new Log((l) => lines.push(l)).part('connection')).init();
    expect(short(lines)).toEqual([expect.stringMatching(/^error: <connection> saved connection cannot be used: /)]);
  });

  it('settings: saved values that are not valid are reported at the start', async () => {
    const { cfg, data } = await start();
    await data.writeJson('settings.json', { backups: { keep: 999 }, container: '; reboot', dashboardUrl: '' });
    const lines: string[] = [];
    await new ConnectionManager(cfg, new SettingsStore(data), new KeyStore(data), new Log((l) => lines.push(l)).part('connection')).init();
    expect(short(lines)).toEqual([
      expect.stringMatching(/^warn: <connection> saved setting is not valid, the default applies: backups: /),
      expect.stringMatching(/^warn: <connection> saved setting is not valid, the default applies: container: /),
    ]);
  });

  it('publishing: names the file that could not be put back', async () => {
    const { app, s, lines, connections } = await start();
    const store = connections.store()!;
    const write = store.write.bind(store);
    let calls = 0;
    store.write = async (name, text) => { if (++calls > 1) throw new Error('disk full'); await write(name, text); throw new Error('connection lost'); };
    const res = await post(app, '/api/publish', { files: { 'services.yaml': { gen: '- B: []\n' } }, baseHashes: { 'services.yaml': await hashOf(app, s) } }, authed(s));
    expect(json(res)).toMatchObject({ error: 'publish-failed', rolledBack: false });
    expect(short(lines)).toContain('error: <publish> services.yaml could not be put back: disk full');
  });

  it('catalogue: a failed weekly check is reported once, not on every page load', async () => {
    const { app, s, lines } = await start('info', async () => { throw new Error('offline'); });
    await put(app, '/api/catalog', { autoCheck: true }, authed(s));
    await get(app, '/api/catalog', s); await get(app, '/api/catalog', s);
    expect(short(lines)).toEqual(['warn: <catalog> check for a new version failed: GitHub: offline']);
    await post(app, '/api/catalog/fetch', {}, authed(s));
    expect(short(lines).at(-1)).toBe('warn: <catalog> gethomepage.dev: offline');
  });
});

describe('log page', () => {
  it('needs a sign-in, and a token to change the levels', async () => {
    const { app, s } = await start();
    for (const url of ['/api/log', '/api/log/homepage']) expect((await app.inject(url)).statusCode, url).toBe(401);
    expect((await put(app, '/api/log/levels', { level: 'debug' }, { cookie: s.cookie })).statusCode).toBe(403);
  });

  it('shows the entries, but not its own requests', async () => {
    const { app, s } = await start('debug');
    await get(app, '/api/log', s); await get(app, '/api/log/homepage', s); await get(app, '/api/state', s);
    const { entries, base, choice } = json(await get(app, '/api/log', s));
    expect({ base, choice }).toEqual({ base: 'debug', choice: {} });
    const http = entries.filter((e: any) => e.part === 'http').map((e: any) => e.msg);
    expect(http.some((m: string) => m.startsWith('GET /api/state 200'))).toBe(true);
    expect(http.some((m: string) => m.includes('/api/log'))).toBe(false);
    expect(entries[0]).toMatchObject({ level: 'info', part: 'auth', msg: 'account created: admin from 127.0.0.1', t: expect.any(Number) });
  });

  it('keeps the last 1000 entries', () => {
    const log = new Log(() => {});
    for (let i = 0; i < 1005; i++) log.part('http').info(String(i));
    expect([log.entries().length, log.entries()[0].msg, log.entries().at(-1)!.msg]).toEqual([1000, '5', '1004']);
  });

  it('levels from the app apply at once, per part, after a restart, and until they are taken back', async () => {
    const { app, s, lines, cfg, data, auth } = await start();
    const levels = (body: object) => put(app, '/api/log/levels', body, authed(s));
    expect((await levels({ level: 'error', parts: { http: 'debug' } })).statusCode).toBe(200);
    await post(app, '/api/login', { username: 'admin', password: 'wrong' });
    expect(short(lines).filter((l) => !l.includes('/api/log/'))).toEqual([expect.stringMatching(/^debug: <http> POST \/api\/login 401/)]); // no warn from auth

    const again = new Log(() => {}); // a restart
    const connections = new ConnectionManager(cfg, new SettingsStore(data), new KeyStore(data)); await connections.init();
    await buildApp({ cfg, data, auth, connections, log: again });
    again.part('auth').warn('hidden'); again.part('http').debug('shown');
    expect(again.entries().map((e) => e.msg)).toEqual(['shown']);

    await levels({});
    lines.length = 0;
    await post(app, '/api/login', { username: 'admin', password: 'wrong' });
    expect(short(lines)).toEqual(['warn: <auth> wrong name or password from 127.0.0.1']);
  });

  it.each([{ level: 'verbose' }, { parts: { other: 'info' } }, { parts: { http: 1 } }])('refuses %j', async (body) => {
    const { app, s } = await start();
    expect((await put(app, '/api/log/levels', body, authed(s))).statusCode).toBe(400);
  });
});

describe("homepage's log", () => {
  const LINE = '[2026-12-26T18:00:00.000Z] error: <httpProxy> ';
  const write = async (text: string) => { await mkdir(path.join(env.cfgDir, 'logs'), { recursive: true }); await writeFile(path.join(env.cfgDir, 'logs', 'homepage.log'), text); };

  it('splits entries and keeps the lines that belong to them', () => {
    expect(parseHomepageLog(`cut off\n    at x\n${LINE}one\n    at y\n[2026-12-26T18:00:01.000Z] info: two\n`)).toEqual([
      { t: Date.UTC(2026, 11, 26, 18), level: 'error', part: 'httpProxy', msg: 'one\n    at y' },
      { t: Date.UTC(2026, 11, 26, 18, 0, 1), level: 'info', part: '', msg: 'two' },
    ]);
  });

  it.each([
    ['HTTP Error 401 calling http://nas:80/api?apikey=GEHEIM&x=1', 'HTTP Error 401 calling http://nas:80/api?apikey=***&x=1'],
    ['http://me:GEHEIM@nas/', 'http://***@nas/'],
    ['{"access_token":"GEHEIM","name":"ok"}', '{"access_token":"***","name":"ok"}'],
    ["{ password: 'GEHEIM' }", '{ password: "***" }'],
    ['"X-Api-Key": "GEHEIM"', '"X-Api-Key": "***"'],
    ['Authorization: Bearer GEHEIM', 'Authorization: ***'],
    ['Error: connect ECONNREFUSED 10.0.0.5:8080', 'Error: connect ECONNREFUSED 10.0.0.5:8080'],
  ])('hides secrets: %s', (text, want) => { expect(maskSecrets(text)).toBe(want); });

  it('stays fast with a long line', () => {
    const t0 = performance.now();
    for (const x of ['a', 'key', 'pass', '://a', 'token: ']) maskSecrets(x.repeat(60_000));
    expect(performance.now() - t0).toBeLessThan(2000);
  });

  it('serves the end of a large file, null without one, and does not follow a link out of the folder', async () => {
    const { app, s } = await start();
    const ask = () => get(app, '/api/log/homepage', s);
    expect(json(await ask())).toEqual({ entries: null });
    await write(Array.from({ length: 20_000 }, (_, i) => `${LINE}entry ${i}`).join('\n') + '\n');
    const { entries } = json(await ask());
    expect([entries.length, entries.at(-1).msg]).toEqual([1000, 'entry 19999']);
    await rm(path.join(env.cfgDir, 'logs'), { recursive: true });
    await mkdir(path.join(env.dir, 'outside')); await writeFile(path.join(env.dir, 'outside', 'homepage.log'), `${LINE}foreign\n`);
    await symlink(path.join(env.dir, 'outside'), path.join(env.cfgDir, 'logs'), 'junction');
    expect((await ask()).statusCode).toBe(403);
  });
});
