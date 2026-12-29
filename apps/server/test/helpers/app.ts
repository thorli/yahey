import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildApp } from '../../src/app';
import { AuthService } from '../../src/auth/auth-service';
import type { ServerConfig } from '../../src/config';
import { ConnectionManager } from '../../src/connection';
import { DataStore } from '../../src/data-store';
import { KeyStore } from '../../src/keys';
import { Log } from '../../src/log';
import { SettingsStore } from '../../src/settings';

import type { FetchLike } from '../../src/catalog-update';
export const FAST = { N: 2 ** 10, r: 8, p: 1 };
export const PW = 'Ein gutes Passwort für den Test';

export interface Env { dir: string; cfgDir: string; web: string }
const created: Array<{ auth: AuthService; connections: ConnectionManager }> = [];

/** Creates a fresh temporary folder with config/ and web/ per test and cleans up afterwards. */
export function useTempEnv(): Env {
  const env = { dir: '', cfgDir: '', web: '' };
  beforeEach(async () => {
    env.dir = await mkdtemp(path.join(tmpdir(), 'hpe-app-'));
    env.cfgDir = path.join(env.dir, 'config'); env.web = path.join(env.dir, 'web');
    await mkdir(env.cfgDir); await mkdir(env.web);
    await writeFile(path.join(env.cfgDir, 'services.yaml'), '- A:\n');
    await writeFile(path.join(env.web, 'index.html'), '<html>app</html>');
  });
  afterEach(async () => {
    const items = created.splice(0);
    await Promise.all(items.map((i) => i.auth.sessions.flush().catch(() => {})));
    items.forEach((i) => i.connections.close());
    await rm(env.dir, { recursive: true, force: true });
  });
  return env;
}

export async function make(env: Env, over: Partial<ServerConfig> = {}, extra: { store?: boolean; lines?: string[]; fetch?: FetchLike } = {}) {
  const cfg: ServerConfig = {
    host: '127.0.0.1', port: 0, dataDir: path.join(env.dir, 'data'), configDir: extra.store === false ? null : env.cfgDir,
    browseRoots: [env.dir], webDir: env.web, trustProxy: false, devNoAuth: false, debug: false, logLevel: 'info', ...over,
  };
  const log = new Log((line) => { extra.lines?.push(line); }, cfg.logLevel);
  const data = new DataStore(cfg.dataDir); await data.init();
  const auth = new AuthService(data, { scrypt: FAST, log: log.part('auth') }); await auth.init();
  const connections = new ConnectionManager(cfg, new SettingsStore(data), new KeyStore(data), log.part('connection')); await connections.init();
  created.push({ auth, connections });
  const app = await buildApp({ cfg, data, auth, connections, log, fetch: extra.fetch });
  return { app, auth, cfg, data, connections, log };
}

export const json = (res: LightMyRequestResponse) => res.json() as Record<string, any>;
export const post = (app: FastifyInstance, url: string, body: unknown, headers: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url, payload: body as object, headers });
export const put = (app: FastifyInstance, url: string, body: unknown, headers: Record<string, string> = {}) =>
  app.inject({ method: 'PUT', url, payload: body as object, headers });
/** the session cookie that was set (not one sent for deletion with an empty value) */
export const cookieOf = (res: LightMyRequestResponse) => res.cookies.find((c) => /hpe_session/.test(c.name) && c.value);

/** Initial setup and login credentials for the following requests */
export async function setup(app: FastifyInstance, username = 'admin', password = PW) {
  const res = await post(app, '/api/setup', { username, password });
  expect(res.statusCode).toBe(200);
  const c = cookieOf(res)!;
  return { cookie: `${c.name}=${c.value}`, csrf: json(res).csrf as string, res };
}
export const authed = (s: { cookie: string; csrf: string }) => ({ cookie: s.cookie, 'x-hpe-csrf': s.csrf });
export const get = (app: FastifyInstance, url: string, s: { cookie: string }) => app.inject({ url, headers: { cookie: s.cookie } });
