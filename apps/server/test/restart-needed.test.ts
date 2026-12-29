import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { maySameFolder, parseInspect } from '../src/homepage-info';
import { SettingsStore } from '../src/settings';
import { authed, get, json, make, post, put, setup, useTempEnv } from './helpers/app';

const env = useTempEnv();
const closers: Array<() => unknown> = [];
afterEach(async () => { for (const c of closers.splice(0)) await c(); });

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from([0, 255, 128, 13, 10])]);

/** App with an icon folder and a Docker proxy: a restart gives `docker.status` once `docker.during` is done, a question about homepage gives `docker.info` (null = not allowed) */
async function start() {
  const docker = { status: 204, during: async () => {}, info: null as (() => object) | null };
  const srv = http.createServer((req, res) => {
    if (req.method === 'GET') return void (docker.info ? res.end(JSON.stringify(docker.info())) : res.writeHead(405).end('Method Not Allowed'));
    void docker.during().then(() => res.writeHead(docker.status).end());
  });
  await new Promise<void>((r) => { srv.listen(0, '127.0.0.1', r); });
  closers.push(() => { srv.closeAllConnections(); srv.close(); });
  const icons = path.join(env.dir, 'icons'); await mkdir(icons);
  const { app, data } = await make(env, { dockerProxy: `http://127.0.0.1:${(srv.address() as AddressInfo).port}` });
  const s = await setup(app); const h = authed(s);
  const save = (body: object) => put(app, '/api/settings', body, h);
  expect((await save({ imageDirs: { icons, images: '' }, container: 'homepage' })).statusCode).toBe(200);
  return {
    data, docker, save,
    look: async () => json(await get(app, '/api/homepage', s)),
    needed: async () => json(await get(app, '/api/settings', s)).restartNeeded,
    restart: () => post(app, '/api/homepage/restart', {}, h),
    upload: async (name: string, query = '') => (await app.inject({ method: 'PUT', url: `/api/images/icons/${name}${query}`, payload: PNG, headers: { ...h, 'content-type': 'application/octet-stream' } })).statusCode,
    remove: async (name: string) => (await app.inject({ method: 'DELETE', url: `/api/images/icons/${name}`, headers: h })).statusCode,
  };
}

describe('homepage needs a restart for new pictures', () => {
  it('after a new picture, not after a replaced or deleted one', async () => {
    const { needed, upload, remove, save } = await start();
    expect(await needed()).toBe(false);
    expect(await upload('a.png')).toBe(200); expect(await needed()).toBe(true);
    expect((await save({ restartNeeded: false })).statusCode).toBe(200); expect(await needed()).toBe(false);
    expect(await upload('a.png')).toBe(409); expect(await needed()).toBe(false);
    expect(await upload('a.png', '?overwrite=1')).toBe(200); expect(await needed()).toBe(false);
    expect(await remove('a.png')).toBe(200); expect(await needed()).toBe(false);
    expect((await save({ restartNeeded: true })).statusCode).toBe(400);
  });

  it('a restart clears it, a failed one does not', async () => {
    const { needed, upload, restart, docker } = await start();
    await upload('a.png');
    docker.status = 500; expect((await restart()).statusCode).toBe(500); expect(await needed()).toBe(true);
    docker.status = 204; expect(json(await restart())).toEqual({ ok: true, restartNeeded: false, state: null }); expect(await needed()).toBe(false);
  });

  it('a picture uploaded while homepage restarts needs another restart', async () => {
    const { needed, upload, restart, docker } = await start();
    await upload('a.png');
    docker.during = async () => { await upload('b.png'); };
    expect(json(await restart())).toEqual({ ok: true, restartNeeded: true, state: null }); expect(await needed()).toBe(true);
  });

  it('is kept in the data folder; older settings have none', async () => {
    const { upload, data } = await start();
    await upload('a.png');
    expect((await new SettingsStore(data).load()).restartNeeded).toBe(true);
    await data.writeJson('settings.json', { container: 'homepage' });
    const old = new SettingsStore(data);
    expect((await old.load()).restartNeeded).toBe(false); expect(old.problems).toEqual([]);
  });

  it('another config folder starts without it, the same one keeps it', async () => {
    const { needed, upload, save } = await start();
    await upload('a.png');
    expect((await save({ connection: { type: 'local', dir: env.cfgDir } })).statusCode).toBe(200); expect(await needed()).toBe(true);
    const other = path.join(env.dir, 'other'); await mkdir(other); await writeFile(path.join(other, 'services.yaml'), '- A:\n');
    expect((await save({ connection: { type: 'local', dir: other } })).statusCode).toBe(200); expect(await needed()).toBe(false);
  });

  it('an upload succeeds even if the note cannot be saved', async () => {
    const { needed, upload, data } = await start();
    const write = data.writeJson.bind(data);
    data.writeJson = async () => { throw new Error('disk full'); };
    expect(await upload('a.png')).toBe(200);
    data.writeJson = write; expect(await needed()).toBe(false);
  });

  it('homepage restarts even if the note cannot be saved, and the reason of a failed restart is not hidden', async () => {
    const { needed, upload, restart, docker, data } = await start();
    await upload('a.png');
    data.writeJson = async () => { throw new Error('disk full'); };
    expect(json(await restart())).toEqual({ ok: true, restartNeeded: true, state: null }); expect(await needed()).toBe(true);
    docker.status = 500; expect(json(await restart()).message).not.toContain('disk full'); expect(await needed()).toBe(true);
  });
});

/** Docker's answer about homepage, with an environment that must stay on the server */
const container = (StartedAt: string, more: { State?: object; Mounts?: object[] } = {}) => ({
  Config: { Labels: { 'org.opencontainers.image.version': 'v2.10.0', 'traefik.auth': 'hidden-label' }, Env: ['HOMEPAGE_VAR_KEY=hidden-env'] },
  Mounts: more.Mounts ?? [], State: { Running: true, StartedAt, ...more.State },
});

describe('what Docker says about homepage', () => {
  it('a restart made elsewhere clears the note, but not for a picture uploaded after it', async () => {
    const { needed, upload, look, docker } = await start();
    let at = '2026-12-27T10:00:00.5Z'; docker.info = () => container(at);
    await upload('a.png'); expect((await look()).restartNeeded).toBe(true);
    at = '2026-12-27T11:00:00.123456789Z'; await upload('b.png'); expect((await look()).restartNeeded).toBe(true);
    at = '2026-12-27T12:00:00Z'; expect((await look()).restartNeeded).toBe(false); expect(await needed()).toBe(false);
  });

  it('the note stays when the start before the upload is not known or belongs to another container', async () => {
    const { upload, look, docker, save } = await start();
    await upload('a.png');
    docker.info = () => container('2026-12-27T10:00:00Z'); expect((await look()).restartNeeded).toBe(true);
    await upload('b.png'); await save({ container: 'other' });
    docker.info = () => container('2026-12-27T11:00:00Z'); expect((await look()).restartNeeded).toBe(true);
  });

  it('names folders homepage has not mounted, and nothing when Docker may not be asked', async () => {
    const { look, docker } = await start();
    expect(await look()).toEqual({ known: null, restartNeeded: false });
    docker.info = () => container('2026-12-27T10:00:00Z');
    expect(await look()).toEqual({ known: { version: 'v2.10.0', folders: { icons: { host: '', mounted: '' } } }, restartNeeded: false }); // outside a container the place on the host is not known
    docker.info = () => container('2026-12-27T10:00:00Z', { Mounts: [{ Source: '/opt/homepage/icons', Destination: '/app/public/icons' }] });
    expect((await look()).known.folders).toEqual({});
  });

  it('after a restart it waits until homepage is ready, and says when it is not', async () => {
    const { restart, docker } = await start();
    const states = ['starting', 'no answer', 'healthy'];
    docker.info = () => { const Status = states.shift(); return Status === 'no answer' ? {} : container('2026-12-27T10:00:00Z', { State: { Health: { Status } } }); };
    expect(json(await restart()).state).toBe('ready'); expect(states).toEqual([]);
    docker.info = () => container('2026-12-27T10:00:00Z', { State: { Restarting: true } });
    const down = await restart(); expect(down.statusCode).toBe(200); expect(json(down).state).toBe('down');
  });

  it("homepage's environment and labels stay out of answers, settings and errors", async () => {
    const { data, look, docker, upload, restart } = await start();
    docker.info = () => container('2026-12-27T10:00:00Z');
    await upload('a.png');
    expect(JSON.stringify([await look(), json(await restart()), await data.readJson('settings.json', {})])).not.toContain('hidden');
    for (const text of ['HOMEPAGE_VAR_KEY=hidden-env', '{"Config":{"Env":["hidden-env"]}}']) expect(() => parseInspect(text)).toThrow(/^Docker sent an answer that cannot be read$/);
  });
});

describe('parseInspect', () => {
  const mounts = (...Mounts: object[]) => parseInspect(JSON.stringify(container('2026-12-27T10:00:00Z', { Mounts }))).mounts;
  it('finds the folder behind the pictures, also below a mounted parent folder', () => {
    expect(mounts({ Source: '/srv/public', Destination: '/app/public' }, { Source: '/srv/icons', Destination: '/app/public/icons' })).toEqual({ icons: '/srv/icons', images: '/srv/public/images' });
    expect(mounts({ Source: '/x', Destination: '/app/public/icons-old' }, { Source: '/c', Destination: '/app/config' })).toEqual({ icons: '', images: '' });
  });
  it('states', () => {
    const state = (State: object) => parseInspect(JSON.stringify({ State: { Running: true, StartedAt: '', ...State } })).state;
    expect([state({}), state({ Health: { Status: 'healthy' } }), state({ Health: { Status: 'starting' } }), state({ Health: { Status: 'unhealthy' } }), state({ Running: false })]).toEqual(['ready', 'ready', 'starting', 'down', 'down']);
  });
  it('compares only the end of two paths: the start can differ for the same folder', () => {
    for (const other of ['/volume1/docker/homepage/icons', '/@syno/docker/homepage/icons', '/homepage/icons']) expect(maySameFolder('/docker/homepage/icons', other), other).toBe(true);
    for (const other of ['/srv/pictures/icons', '/docker/homepage/icons2']) expect(maySameFolder('/docker/homepage/icons', other), other).toBe(false);
  });
});
