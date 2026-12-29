import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { serverConfigFromEnv } from '../src/config';
import { PW, authed, cookieOf, get, json, make as makeIn, post, setup, useTempEnv } from './helpers/app';
import type { ServerConfig } from '../src/config';

const env = useTempEnv();
const make = (over: Partial<ServerConfig> = {}, extra: { store?: boolean; lines?: string[] } = {}) => makeIn(env, over, extra);

describe('state and initial setup', () => {
  it('before setup: setup required, not signed in', async () => {
    const { app } = await make();
    expect(json(await app.inject('/api/state'))).toMatchObject({ setupRequired: true, authenticated: false });
  });

  it('rejects weak passwords with a reason, without creating the user', async () => {
    const { app } = await make();
    expect(json(await post(app, '/api/setup', { username: 'admin', password: 'kurz' }))).toMatchObject({ error: 'too-short' });
    expect(json(await post(app, '/api/setup', { username: 'admin', password: 'password123' }))).toMatchObject({ error: 'too-common' });
    expect(json(await app.inject('/api/state')).setupRequired).toBe(true);
  });

  it('creates the user, signs in and returns a CSRF token', async () => {
    const { app } = await make();
    const s = await setup(app);
    expect(s.csrf).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(json(await app.inject({ url: '/api/state', headers: { cookie: s.cookie } }))).toMatchObject({ authenticated: true, setupRequired: false, user: { name: 'admin' } });
  });

  it('afterwards /api/setup is gone for good (404)', async () => {
    const { app } = await make();
    await setup(app);
    const again = await post(app, '/api/setup', { username: 'zweiter', password: PW });
    expect(again.statusCode).toBe(404);
    expect(json(again)).toEqual({ error: 'not-found' });
  });

  it('with a setup code the account needs that code', async () => {
    const { app, auth } = await make({ setupCode: 'abc123' });
    expect(json(await app.inject({ url: '/api/state' }))).toMatchObject({ setupRequired: true, setupCodeRequired: true });
    for (const body of [{ username: 'admin', password: PW }, { username: 'admin', password: PW, setupCode: 'abc124' }]) {
      const r = await post(app, '/api/setup', body);
      expect(r.statusCode).toBe(403);
      expect(json(r)).toMatchObject({ error: 'setup-code' });
    }
    expect(auth.needsSetup()).toBe(true);
    expect((await post(app, '/api/setup', { username: 'admin', password: PW, setupCode: 'abc123' })).statusCode).toBe(200);
    expect(json(await app.inject({ url: '/api/state' }))).toMatchObject({ setupRequired: false, setupCodeRequired: false });
  });

  it('concurrent setups create only one user', async () => {
    const { app } = await make();
    const rs = await Promise.all([1, 2, 3].map((i) => post(app, '/api/setup', { username: `u${i}`, password: PW })));
    expect(rs.filter((r) => r.statusCode === 200)).toHaveLength(1);
  });

  it('stores only the hash, never the password', async () => {
    const { app, data } = await make();
    await setup(app);
    const raw = JSON.stringify(await data.readJson('auth.json', {}));
    expect(raw).not.toContain(PW);
    expect(raw).toContain('scrypt$');
  });
});

describe('login', () => {
  it('signs in with correct credentials, case of the user name does not matter', async () => {
    const { app } = await make();
    await setup(app);
    const ok = await post(app, '/api/login', { username: 'ADMIN', password: PW });
    expect(ok.statusCode).toBe(200);
    expect(json(ok)).toMatchObject({ authenticated: true, user: { name: 'admin' } });
  });

  it('answers the same for an unknown user and a wrong password', async () => {
    const { app } = await make();
    await setup(app);
    const wrongPw = await post(app, '/api/login', { username: 'admin', password: 'falsch-falsch' });
    const wrongUser = await post(app, '/api/login', { username: 'niemand', password: 'falsch-falsch' });
    expect(wrongPw.statusCode).toBe(401);
    expect(wrongUser.statusCode).toBe(401);
    expect(wrongPw.body).toBe(wrongUser.body);
    expect(wrongPw.cookies).toHaveLength(0);
  });

  it('blocks after 5 failed attempts with 429 and Retry-After, even the correct password is then rejected', async () => {
    const { app } = await make();
    await setup(app);
    for (let i = 0; i < 5; i++) expect((await post(app, '/api/login', { username: 'admin', password: 'falsch-falsch' })).statusCode).toBe(401);
    const locked = await post(app, '/api/login', { username: 'admin', password: PW });
    expect(locked.statusCode).toBe(429);
    expect(Number(locked.headers['retry-after'])).toBeGreaterThan(0);
    expect(json(locked)).toMatchObject({ error: 'too-many-attempts' });
    expect(locked.cookies).toHaveLength(0);
  });

  it('parallel wrong guesses are limited too: at most 5 are checked, the rest get 429', async () => {
    const { app } = await make();
    await setup(app);
    const rs = await Promise.all(Array.from({ length: 20 }, (_, i) => post(app, '/api/login', { username: 'admin', password: `falsch-falsch-${i}` })));
    expect(rs.filter((r) => r.statusCode === 401)).toHaveLength(5);
    expect(rs.filter((r) => r.statusCode === 429)).toHaveLength(15);
  });

  it('checks the format of the input', async () => {
    const { app } = await make();
    await setup(app);
    for (const body of [{}, { username: 'admin' }, { username: 'admin', password: '' }, { username: 'admin', password: 'x', extra: 1 }, { username: 'a'.repeat(65), password: 'x' }, { username: 'admin', password: 'x'.repeat(513) }]) {
      expect((await post(app, '/api/login', body)).statusCode, JSON.stringify(body).slice(0, 40)).toBe(400);
    }
  });

  it('signs out: the session is invalid afterwards', async () => {
    const { app } = await make();
    const s = await setup(app);
    expect((await app.inject({ method: 'POST', url: '/api/logout', headers: authed(s) })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/config', headers: { cookie: s.cookie } })).statusCode).toBe(401);
  });
});

describe('cookie', () => {
  it('HttpOnly, SameSite=Strict, without Secure on HTTP', async () => {
    const { app } = await make();
    const c = cookieOf((await setup(app)).res)!;
    expect(c).toMatchObject({ name: 'hpe_session', httpOnly: true, sameSite: 'Strict', path: '/' });
    expect(c.secure).toBeFalsy();
    expect(c.maxAge).toBeGreaterThan(3600);
  });

  it('behind a trusted proxy with HTTPS: __Host- name and Secure, no HSTS', async () => {
    const { app } = await make({ trustProxy: true });
    const res = await app.inject({ method: 'POST', url: '/api/setup', payload: { username: 'admin', password: PW }, headers: { 'x-forwarded-proto': 'https' } });
    const c = cookieOf(res)!;
    expect(c.name).toBe('__Host-hpe_session');
    expect(c).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Strict', path: '/' });
    /* it counts for every port of the host name: homepage over plain HTTP next to YAHEY! would no longer open */
    expect(res.headers['strict-transport-security']).toBeUndefined();
  });

  it('without a trusted proxy X-Forwarded-Proto is ignored', async () => {
    const { app } = await make({ trustProxy: false });
    const res = await app.inject({ method: 'POST', url: '/api/setup', payload: { username: 'admin', password: PW }, headers: { 'x-forwarded-proto': 'https' } });
    expect(cookieOf(res)!.name).toBe('hpe_session');
  });

  it('removes a left-over __Host- cookie in a way browsers accept', async () => {
    const { app } = await make();
    await setup(app);
    const res = await app.inject({ method: 'POST', url: '/api/login', payload: { username: 'admin', password: PW }, headers: { cookie: '__Host-hpe_session=old' } });
    const line = [res.headers['set-cookie']].flat().find((c) => c!.startsWith('__Host-hpe_session='));
    expect(line).toMatch(/; Secure/);
  });
});

describe('behind a proxy', () => {
  it('the login limit counts per address the proxy saw, not per address the visitor claims', async () => {
    const { app } = await make({ trustProxy: true });
    await setup(app);
    const codes: number[] = [];
    for (let i = 0; i < 30; i++) codes.push((await post(app, '/api/login', { username: `user${i}`, password: 'wrong' }, { 'x-forwarded-for': `10.9.8.${i}, 203.0.113.7` })).statusCode);
    expect(codes).toContain(429);
  });

  it('a proxy that passes on another Host does not block changes from the same page', async () => {
    const { app } = await make();
    const change = (site?: string) => post(app, '/api/setup', { username: 'admin', password: PW }, { origin: 'https://yahey.example.com', host: 'yahey:8085', ...(site ? { 'sec-fetch-site': site } : {}) });
    expect((await change()).statusCode).toBe(403);
    expect((await change('cross-site')).statusCode).toBe(403);
    expect((await change('same-origin')).statusCode).toBe(200);
  });
});

describe('protected API and CSRF', () => {
  it('a session whose account no longer exists opens nothing', async () => {
    const { app, auth } = await make();
    const { token } = auth.sessions.create('gone');
    expect((await app.inject({ url: '/api/config', headers: { cookie: `hpe_session=${token}` } })).statusCode).toBe(401);
  });

  it('without a session everything except health, state, setup and login is blocked', async () => {
    const { app } = await make();
    expect((await app.inject('/api/health')).statusCode).toBe(200);
    for (const url of ['/api/config', '/api/draft']) expect((await app.inject(url)).statusCode, url).toBe(401);
    for (const url of ['/api/connection/test', '/api/logout', '/api/account']) expect((await post(app, url, {})).statusCode, url).toBe(401);
  });

  it('every other route needs a session, and every change the CSRF token', async () => {
    const source = await readFile(new URL('../src/app.ts', import.meta.url), 'utf8');
    const routes = [...source.matchAll(/\.(get|post|put|delete|patch)\('(\/api\/[^']+)'/g)].map((m) => [m[1].toUpperCase() as 'GET', m[2].replace(':id', 'x')] as const)
      .filter(([, url]) => !['/api/health', '/api/state', '/api/setup', '/api/login'].includes(url));
    expect(routes.map((r) => r.join(' '))).toEqual(expect.arrayContaining(['POST /api/publish', 'DELETE /api/draft', 'PUT /api/catalog', 'GET /api/config']));
    const { app } = await make();
    const s = await setup(app);
    for (const [method, url] of routes) {
      expect((await app.inject({ method, url })).statusCode, `${method} ${url}`).toBe(401);
      if (method !== 'GET') expect((await app.inject({ method, url, headers: { cookie: s.cookie } })).statusCode, `${method} ${url} without token`).toBe(403);
    }
  });

  it('with a session reads are allowed, changes need the CSRF token', async () => {
    const { app } = await make();
    const s = await setup(app);
    expect((await app.inject({ url: '/api/config', headers: { cookie: s.cookie } })).statusCode).toBe(200);
    const noToken = await app.inject({ method: 'POST', url: '/api/connection/test', headers: { cookie: s.cookie } });
    expect(noToken.statusCode).toBe(403);
    expect(json(noToken).error).toBe('csrf');
    const wrong = await app.inject({ method: 'POST', url: '/api/connection/test', headers: { cookie: s.cookie, 'x-hpe-csrf': 'falsch' } });
    expect(wrong.statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/api/connection/test', headers: authed(s) })).statusCode).toBe(200);
  });

  it('the token of one session is not valid for another', async () => {
    const { app } = await make();
    const a = await setup(app);
    const b = json(await post(app, '/api/login', { username: 'admin', password: PW }));
    const loginB = await post(app, '/api/login', { username: 'admin', password: PW });
    const cb = cookieOf(loginB)!;
    const res = await app.inject({ method: 'POST', url: '/api/connection/test', headers: { cookie: `${cb.name}=${cb.value}`, 'x-hpe-csrf': a.csrf } });
    expect(res.statusCode).toBe(403);
    expect(b.csrf).not.toBe(a.csrf);
  });

  it('rejects changes with a foreign Origin or Sec-Fetch-Site, even without a session', async () => {
    const { app } = await make();
    const base = { host: 'editor.local:8080' };
    const evil = await app.inject({ method: 'POST', url: '/api/login', payload: { username: 'a', password: 'b' }, headers: { ...base, origin: 'https://boese.example' } });
    expect(evil.statusCode).toBe(403);
    const cross = await app.inject({ method: 'POST', url: '/api/login', payload: { username: 'a', password: 'b' }, headers: { ...base, 'sec-fetch-site': 'cross-site' } });
    expect(cross.statusCode).toBe(403);
    const same = await app.inject({ method: 'POST', url: '/api/login', payload: { username: 'a', password: 'b' }, headers: { ...base, origin: 'http://editor.local:8080', 'sec-fetch-site': 'same-origin' } });
    expect(same.statusCode).toBe(401); // reaches the login, only the data is wrong
  });

  it('accepts only JSON as a body (no form CSRF)', async () => {
    const { app } = await make();
    const res = await app.inject({ method: 'POST', url: '/api/login', payload: 'username=a&password=b', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    expect(res.statusCode).toBe(415);
  });

  it('GET /api/config returns files with hash; 409 without a connection', async () => {
    const a = await make();
    const s = await setup(a.app);
    const r = json(await a.app.inject({ url: '/api/config', headers: { cookie: s.cookie } }));
    expect(r.files[0]).toMatchObject({ name: 'services.yaml', text: '- A:\n' });
    const b = await make({ dataDir: path.join(env.dir, 'data2') }, { store: false });
    const s2 = await setup(b.app);
    expect((await b.app.inject({ url: '/api/config', headers: { cookie: s2.cookie } })).statusCode).toBe(409);
  });

  it('folder picker stays within the allowed areas', async () => {
    const { app } = await make();
    const s = await setup(app);
    const browse = (dir: string) => post(app, '/api/connection/browse', { path: dir }, { cookie: s.cookie, 'x-hpe-csrf': s.csrf });
    const ok = await browse(env.dir);
    expect(json(ok).entries.map((e: { name: string }) => e.name).sort()).toEqual(['config', 'data', 'web']);
    expect((await browse(path.dirname(env.dir))).statusCode).toBe(403);
  });
});

describe('change account', () => {
  it('requires the current password', async () => {
    const { app } = await make();
    const s = await setup(app);
    const res = await post(app, '/api/account', { currentPassword: 'falsch-falsch', newPassword: 'Ein ganz neues Passwort' }, authed(s));
    expect(res.statusCode).toBe(401);
  });

  it('changes the password, ends all old sessions and issues a new one', async () => {
    const { app } = await make();
    const s = await setup(app);
    const other = cookieOf(await post(app, '/api/login', { username: 'admin', password: PW }))!;
    const res = await post(app, '/api/account', { currentPassword: PW, newPassword: 'Ein ganz neues Passwort' }, authed(s));
    expect(res.statusCode).toBe(200);
    const fresh = cookieOf(res)!;
    expect((await app.inject({ url: '/api/config', headers: { cookie: s.cookie } })).statusCode).toBe(401);
    expect((await app.inject({ url: '/api/config', headers: { cookie: `${other.name}=${other.value}` } })).statusCode).toBe(401);
    expect((await app.inject({ url: '/api/config', headers: { cookie: `${fresh.name}=${fresh.value}` } })).statusCode).toBe(200);
    expect((await post(app, '/api/login', { username: 'admin', password: PW })).statusCode).toBe(401);
    expect((await post(app, '/api/login', { username: 'admin', password: 'Ein ganz neues Passwort' })).statusCode).toBe(200);
  });

  it('changes the user name and rejects weak new passwords and empty changes', async () => {
    const { app } = await make();
    const s = await setup(app);
    expect(json(await post(app, '/api/account', { currentPassword: PW, newPassword: 'kurz' }, authed(s))).error).toBe('too-short');
    expect(json(await post(app, '/api/account', { currentPassword: PW }, authed(s))).error).toBe('bad-input');
    const ok = await post(app, '/api/account', { currentPassword: PW, newUsername: 'newname' }, authed(s));
    expect(json(ok), JSON.stringify(json(ok))).toMatchObject({ user: { name: 'newname' } });
    expect((await post(app, '/api/login', { username: 'newname', password: PW })).statusCode).toBe(200);
  });
});

describe('headers and log', () => {
  it('sets Content-Security-Policy and further headers on the UI and the API', async () => {
    const { app } = await make();
    for (const url of ['/', '/api/state']) {
      const h = (await app.inject(url)).headers;
      expect(h['content-security-policy'], url).toContain("script-src 'self'");
      expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(h['content-security-policy']).not.toMatch(/script-src[^;]*unsafe/);
      expect(h['x-content-type-options']).toBe('nosniff');
      expect(h['referrer-policy']).toBe('no-referrer');
    }
    expect((await app.inject('/api/state')).headers['cache-control']).toBe('no-store');
  });

  it('writes neither passwords nor session values to the log, on any level', async () => {
    const lines: string[] = [];
    const { app } = await make({ logLevel: 'debug' }, { lines });
    const s = await setup(app);
    await post(app, '/api/login', { username: 'falsch-falsch-geheim', password: 'falsch-falsch-geheim' }); // the password typed into the name field
    await post(app, '/api/account', { currentPassword: PW, newPassword: 'Ein ganz neues Passwort' }, authed(s));
    const token = s.cookie.split('=')[1];
    expect(lines.length).toBeGreaterThan(3); // something was logged at all
    for (const secret of [PW, 'falsch-falsch-geheim', 'Ein ganz neues Passwort', token, s.csrf]) expect(lines.join('\n')).not.toContain(secret);
  });
});

describe('UI', () => {
  it('serves index.html and falls back to it for unknown paths, but not for /api', async () => {
    const { app } = await make();
    expect((await app.inject('/')).body).toContain('app');
    expect((await app.inject('/irgendwas/unten')).body).toContain('app');
    const api = await app.inject('/api/gibts-nicht');
    expect(api.statusCode).toBe(404);
    expect(json(api)).toMatchObject({ error: 'not-found' });
  });

  it('without a built UI / answers with 404', async () => {
    const { app } = await make({ webDir: null });
    expect((await app.inject('/')).statusCode).toBe(404);
  });
});

describe('development override', () => {
  it('HPE_DEV_NOAUTH=1 allows the API without login', async () => {
    const { app } = await make({ devNoAuth: true });
    expect(json(await app.inject('/api/state')).authenticated).toBe(true);
    expect((await app.inject('/api/config')).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/api/connection/test' })).statusCode).toBe(200);
  });
});

describe('serverConfigFromEnv', () => {
  it('takes safe defaults: reachable locally only, no proxy trust, no development override', () => {
    const c = serverConfigFromEnv({}, '/work');
    expect(c).toMatchObject({ host: '127.0.0.1', port: 8085, devNoAuth: false, debug: false, trustProxy: false, configDir: null });
    expect(path.isAbsolute(c.dataDir)).toBe(true);
  });
  it('reads environment variables and uses the config folder as the default for the folder picker', () => {
    const c = serverConfigFromEnv({ HPE_HOST: '0.0.0.0', HPE_PORT: '9000', HPE_CONFIG_DIR: '/config', HPE_DEV_NOAUTH: '1', HPE_TRUST_PROXY: '1' }, '/work');
    expect(c).toMatchObject({ host: '0.0.0.0', port: 9000, devNoAuth: true, trustProxy: true });
    expect(c.browseRoots).toEqual([path.resolve('/work', '/config')]);
  });
  it('rejects an invalid port', () => {
    expect(() => serverConfigFromEnv({ HPE_PORT: 'abc' })).toThrow(/HPE_PORT/);
    expect(() => serverConfigFromEnv({ HPE_PORT: '70000' })).toThrow(/HPE_PORT/);
  });
});

describe('developer mode (HPE_DEBUG)', () => {
  const env = useTempEnv();
  it('is read from the environment, only "1" turns it on', () => {
    expect(serverConfigFromEnv({ HPE_DEBUG: '1' }, '/work').debug).toBe(true);
    expect(serverConfigFromEnv({ HPE_DEBUG: 'true' }, '/work').debug).toBe(false);
    expect(serverConfigFromEnv({}, '/work').debug).toBe(false);
  });
  it('the state reports debug, even before login', async () => {
    const on = await makeIn(env, { debug: true });
    expect((await on.app.inject({ method: 'GET', url: '/api/state' })).json()).toMatchObject({ debug: true, authenticated: false });
    const off = await makeIn(env, { debug: false });
    expect((await off.app.inject({ method: 'GET', url: '/api/state' })).json()).toMatchObject({ debug: false });
  });
});
