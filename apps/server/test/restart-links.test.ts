import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { serverConfigFromEnv } from '../src/config';
import { linkProblem } from '../src/links';
import { authed, get, json, make, post, put, setup, useTempEnv } from './helpers/app';
import { freePort, startSftpServer } from './helpers/sftp-server';

const env = useTempEnv();
const closers: Array<() => unknown> = [];
afterEach(async () => { for (const c of closers.splice(0)) await c(); });

async function serve(handler: http.RequestListener): Promise<string> {
  const s = http.createServer(handler);
  await new Promise<void>((r) => { s.listen(0, '127.0.0.1', r); });
  closers.push(() => { s.closeAllConnections(); s.close(); });
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
}

describe('restarting homepage', () => {
  it('through the Docker proxy: only the named container, and only once both are set', async () => {
    const calls: string[] = []; let status = 204;
    const proxy = await serve((req, res) => { calls.push(`${req.method} ${req.url}`); res.writeHead(status).end(); });
    const { app } = await make(env, { dockerProxy: proxy });
    expect((await post(app, '/api/homepage/restart', {})).statusCode).toBe(401);
    const s = await setup(app); const h = authed(s);
    expect((await post(app, '/api/homepage/restart', {}, h)).statusCode).toBe(404);
    for (const container of ['a b', '../x', '-f', '$(id)']) expect((await put(app, '/api/settings', { container }, h)).statusCode, container).toBe(400);
    expect(json(await put(app, '/api/settings', { container: ' homepage ' }, h))).toMatchObject({ container: 'homepage', canRestart: true });
    expect(calls).toEqual([]);
    expect((await post(app, '/api/homepage/restart', {}, h)).statusCode).toBe(200);
    expect(calls.filter((c) => c.startsWith('POST'))).toEqual(['POST /containers/homepage/restart']);
    for (const [from, to] of [[404, 404], [403, 403], [500, 500]]) { status = from; expect((await post(app, '/api/homepage/restart', {}, h)).statusCode).toBe(to); }
  });

  it('says why the Docker proxy cannot be reached', async () => {
    const { app } = await make(env, { dockerProxy: `http://127.0.0.1:${await freePort()}` });
    const h = authed(await setup(app));
    await put(app, '/api/settings', { container: 'homepage' }, h);
    expect(json(await post(app, '/api/homepage/restart', {}, h)).message).toContain('ECONNREFUSED');
  });

  it('a local connection without a proxy cannot restart', async () => {
    const { app } = await make(env);
    const s = await setup(app);
    expect(json(await put(app, '/api/settings', { container: 'homepage' }, authed(s))).canRestart).toBe(false);
    expect((await post(app, '/api/homepage/restart', {}, authed(s))).statusCode).toBe(404);
  });

  it('over SSH: runs docker restart and passes on what went wrong', async () => {
    const { app } = await make(env);
    const s = await setup(app); const h = authed(s);
    const root = path.join(env.dir, 'remote'); await mkdir(path.join(root, 'config'), { recursive: true });
    const { publicKey } = json(await post(app, '/api/connection/keypair', {}, h));
    const commands: string[] = []; let answer: { code: number; stdout?: string; stderr?: string } = { code: 0 };
    const srv = await startSftpServer({ root, authorizedKey: publicKey, exec: (c) => { commands.push(c); return answer; } });
    closers.push(() => srv.close());
    const connection = { type: 'ssh', host: '127.0.0.1', port: srv.port, username: 'editor', dir: '/config', hostKey: srv.hostKey };
    expect(json(await put(app, '/api/settings', { connection, container: 'homepage' }, h)).canRestart).toBe(true);
    expect((await post(app, '/api/homepage/restart', {}, h)).statusCode).toBe(200);
    expect(commands.filter((c) => c.includes('restart'))).toEqual([expect.stringMatching(/ docker restart homepage$/)]);
    answer = { code: 1, stderr: 'permission denied while trying to connect to the Docker daemon' };
    const failed = await post(app, '/api/homepage/restart', {}, h);
    expect(failed.statusCode).toBe(500); expect(json(failed).message).toContain('permission denied');

    /* asked for by field, so that homepage's environment does not even reach YAHEY! */
    const folders = async (...sources: string[]) => {
      answer = { code: 0, stdout: JSON.stringify({ Config: { Labels: { 'org.opencontainers.image.version': 'v2.11.0' } }, State: { Running: true, StartedAt: '2026-12-27T22:00:00Z' }, Mounts: sources.map((Source) => ({ Source, Destination: '/app/public/icons' })) }) };
      const { known } = json(await get(app, '/api/homepage', s)); expect(known.version).toBe('v2.11.0'); return known.folders;
    };
    await mkdir(path.join(root, 'homepage', 'icons'), { recursive: true });
    expect((await put(app, '/api/settings', { imageDirs: { icons: '/homepage/icons', images: '' } }, h)).statusCode).toBe(200);
    expect(await folders()).toEqual({ icons: { host: '/homepage/icons', mounted: '' } });
    expect(await folders('/homepage/icons')).toEqual({});
    expect(await folders('/srv/pictures')).toEqual({ icons: { host: '/homepage/icons', mounted: '/srv/pictures' } });
    expect(commands.at(-1)).toMatch(/ docker container inspect --format '.*' homepage$/);
    expect(commands.at(-1)!.match(/{{.*?}}/g)).toEqual(['{{json (index .Config.Labels "org.opencontainers.image.version")}}', '{{json .State}}', '{{json .Mounts}}']);
  });

  it('HPE_DOCKER_PROXY: an address without a path', () => {
    const of = (v: string) => serverConfigFromEnv({ HPE_DOCKER_PROXY: v }).dockerProxy;
    expect([of('tcp://proxy:2375'), of('http://proxy:2375/'), of('')]).toEqual(['http://proxy:2375', 'http://proxy:2375', null]);
    for (const v of ['/var/run/docker.sock', 'http://proxy/x']) expect(() => of(v), v).toThrow(/HPE_DOCKER_PROXY/);
  });
});

describe('checking links', () => {
  it('reports missing pages and services, not a login or a server without HEAD', async () => {
    const base = await serve((req, res) => {
      if (req.url === '/nohead') return void res.writeHead(req.method === 'HEAD' ? 501 : 200).end();
      if (req.url === '/slow') return;
      res.writeHead(Number(req.url!.slice(1)), { location: 'http://127.0.0.1:1/' }).end();
    });
    const { app } = await make(env);
    const s = await setup(app);
    const dead = `http://127.0.0.1:${await freePort()}/`;
    const urls = [...['/200', '/302', '/401', '/404', '/502', '/nohead'].map((p) => base + p), dead];
    expect((await post(app, '/api/links/check', { urls })).statusCode).toBe(401);
    expect(json(await post(app, '/api/links/check', { urls }, authed(s))).problems).toEqual({ [`${base}/404`]: 404, [`${base}/502`]: 502, [dead]: 'down' });
    expect(await linkProblem(`${base}/slow`, 100)).toBe('down');
  });

  it('never sends a name and password from an address, and an odd one does not stop the others', async () => {
    const sent: Array<string | undefined> = [];
    const base = await serve((req, res) => { sent.push(req.headers.authorization); res.writeHead(req.url === '/gone' ? 404 : 401).end(); });
    const { app } = await make(env);
    const s = await setup(app);
    const at = (login: string) => base.replace('//', `//${login}@`);
    const urls = [`${at('bob:secret')}/`, `${at('bob:50%')}/`, `${at('bob:secret')}/gone`];
    const r = await post(app, '/api/links/check', { urls }, authed(s));
    expect([r.statusCode, json(r).problems]).toEqual([200, { [urls[2]]: 404 }]);
    expect(sent).toEqual([undefined, undefined, undefined, undefined]); // the 404 is asked twice: HEAD, then GET
  });

  it('refuses other protocols, broken addresses and long lists', async () => {
    const { app } = await make(env);
    const s = await setup(app);
    for (const urls of [['file:///etc/passwd'], ['http://['], Array(21).fill('http://a')]) expect((await post(app, '/api/links/check', { urls }, authed(s))).statusCode).toBe(400);
  });
});
