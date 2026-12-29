import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SettingsStore } from '../src/settings';
import { authed, get, json, make, post, put, setup, useTempEnv } from './helpers/app';
import { linkOrSkip } from './helpers/link';
import { startSftpServer } from './helpers/sftp-server';
import type { TestSftpServer } from './helpers/sftp-server';

const env = useTempEnv();
let srv: TestSftpServer | null = null;
afterEach(async () => { await srv?.close(); srv = null; });

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from([0, 255, 128, 13, 10])]);
type App = Awaited<ReturnType<typeof make>>['app'];
type Login = Awaited<ReturnType<typeof setup>>;
const upload = (app: App, s: Login, url: string, data: Buffer | string = PNG, headers: Record<string, string> = {}) =>
  app.inject({ method: 'PUT', url: `/api/images/${url}`, payload: data, headers: { ...authed(s), 'content-type': 'application/octet-stream', ...headers } });
const remove = (app: App, s: Login, url: string, headers: Record<string, string> = {}) =>
  app.inject({ method: 'DELETE', url: `/api/images/${url}`, headers: { ...authed(s), ...headers } });

/** App with both picture folders set, in this machine's file system */
async function local(over = {}) {
  const icons = path.join(env.dir, 'icons'); const images = path.join(env.dir, 'images');
  await mkdir(icons); await mkdir(images);
  const { app, data } = await make(env, over);
  const s = await setup(app);
  const r = await put(app, '/api/settings', { imageDirs: { icons, images } }, authed(s));
  expect(json(r).imageDirs).toEqual({ icons, images });
  return { app, s, icons, images, data };
}

describe('pictures in the folders of homepage', () => {
  it('uploads and reads back the same bytes, also a second time only with overwrite', async () => {
    const { app, s, icons } = await local();
    expect(json(await upload(app, s, 'icons/nas.png'))).toEqual({ url: '/icons/nas.png' });
    expect(await readFile(path.join(icons, 'nas.png'))).toEqual(PNG);
    expect(await readdir(icons)).toEqual(['nas.png']);
    await writeFile(path.join(icons, 'notes.txt'), 'x');
    expect(json(await get(app, '/api/images/icons', s))).toEqual({ files: ['nas.png'] });
    const r = await get(app, '/api/images/icons/nas.png', s);
    expect(r.rawPayload).toEqual(PNG);
    expect(r.headers).toMatchObject({ 'content-type': 'image/png', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
    const other = Buffer.concat([PNG, Buffer.from('2')]);
    const again = await upload(app, s, 'icons/nas.png', other);
    expect([again.statusCode, json(again).error]).toEqual([409, 'image-exists']);
    expect(await readFile(path.join(icons, 'nas.png'))).toEqual(PNG);
    expect((await upload(app, s, 'icons/nas.png?overwrite=1', other)).statusCode).toBe(200);
    expect(await readFile(path.join(icons, 'nas.png'))).toEqual(other);
    expect((await get(app, '/api/images/icons/missing.png', s)).statusCode).toBe(404);
    /* a file put there by hand, with a name an upload would not get */
    const byHand = `Größtes Büro ${'ü'.repeat(60)}.png`;
    await writeFile(path.join(icons, byHand), PNG);
    expect(json(await get(app, '/api/images/icons', s)).files).toContain(byHand);
    expect((await get(app, `/api/images/icons/${encodeURIComponent(byHand)}`, s)).rawPayload).toEqual(PNG);
  });

  it('deletes a picture, and only that', async () => {
    const { app, s, icons } = await local();
    for (const n of ['a.png', 'b.png']) await writeFile(path.join(icons, n), PNG);
    await writeFile(path.join(icons, 'notes.txt'), 'x');
    expect((await remove(app, s, 'icons/a.png', { 'x-hpe-csrf': '' })).statusCode).toBe(403);
    expect(json(await remove(app, s, 'icons/a.png'))).toEqual({ removed: true });
    expect(json(await remove(app, s, 'icons/a.png'))).toEqual({ removed: false });
    for (const n of ['notes.txt', '..%2Ficons%2Fb.png', '.png']) expect((await remove(app, s, `icons/${n}`)).statusCode, n).toBe(400);
    expect((await readdir(icons)).sort()).toEqual(['b.png', 'notes.txt']);
  });

  it('does the same over SSH', async () => {
    const root = path.join(env.dir, 'remote');
    await mkdir(path.join(root, 'config'), { recursive: true }); await mkdir(path.join(root, 'pics'));
    const { app } = await make(env);
    const s = await setup(app);
    const k = json(await post(app, '/api/connection/keypair', {}, authed(s)));
    srv = await startSftpServer({ root, authorizedKey: k.publicKey });
    const connection = { type: 'ssh', host: '127.0.0.1', port: srv.port, username: 'editor', dir: '/config', hostKey: srv.hostKey };
    const save = (images: string) => put(app, '/api/settings', { connection, imageDirs: { icons: '', images } }, authed(s));
    expect(json(await save('/nope'))).toMatchObject({ error: 'validation', field: 'images' });
    expect((await save('/pics/../config')).statusCode).toBe(400);
    expect((await save('/pics/')).statusCode).toBe(200);
    expect((await upload(app, s, 'images/bg.png')).statusCode).toBe(200);
    expect((await upload(app, s, 'images/bg.png')).statusCode).toBe(409);
    expect((await upload(app, s, 'images/bg.png?overwrite=1')).statusCode).toBe(200);
    expect(await readdir(path.join(root, 'pics'))).toEqual(['bg.png']);
    expect(json(await get(app, '/api/images/images', s))).toEqual({ files: ['bg.png'] });
    expect((await get(app, '/api/images/images/bg.png', s)).rawPayload).toEqual(PNG);
    expect((await get(app, '/api/images/images/missing.png', s)).statusCode).toBe(404);
    expect(json(await remove(app, s, 'images/bg.png'))).toEqual({ removed: true });
    expect(await readdir(path.join(root, 'pics'))).toEqual([]);
    expect(json(await remove(app, s, 'images/bg.png'))).toEqual({ removed: false });
  });

  it('refuses other names, other content and pictures that are too large', async () => {
    const { app, s, icons } = await local();
    for (const name of ['..%2Fx.png', 'x.html', '.png', '.hidden.png', 'a%2Fb.png', 'a%5Cb.png', 'a%00.png', 'a%0A.png', 'a%3Ab.png']) expect((await upload(app, s, `icons/${name}`)).statusCode, name).toBe(400);
    for (const [name, data] of [['x.png', '<html></html>'], ['x.jpg', PNG], ['x.svg', 'hello'], ['x.svg', '<html></html>'], ['x.png', '']] as const) expect((await upload(app, s, `icons/${name}`, data)).statusCode, name).toBe(400);
    expect((await upload(app, s, 'icons/x.svg', '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"/>')).statusCode).toBe(200);
    expect((await upload(app, s, 'other/x.png')).statusCode).toBe(400);
    const max = 10 * 1024 * 1024;
    expect((await upload(app, s, 'icons/big.png', Buffer.concat([PNG, Buffer.alloc(max + 1 - PNG.length)]))).statusCode).toBe(413);
    expect((await upload(app, s, 'icons/fits.png', Buffer.concat([PNG, Buffer.alloc(max - PNG.length)]))).statusCode).toBe(200);
    expect((await readdir(icons)).sort()).toEqual(['fits.png', 'x.svg']);
  });

  it('needs a login, the CSRF token and a folder that is set', async () => {
    const { app } = await make(env);
    expect((await app.inject({ url: '/api/images/icons' })).statusCode).toBe(401);
    expect((await app.inject({ url: '/api/images/icons/a.png' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'PUT', url: '/api/images/icons/a.png', payload: PNG, headers: { 'content-type': 'application/octet-stream' } })).statusCode).toBe(401);
    const s = await setup(app);
    expect((await upload(app, s, 'icons/a.png', PNG, { 'x-hpe-csrf': '' })).statusCode).toBe(403);
    for (const r of [await upload(app, s, 'icons/a.png'), await get(app, '/api/images/icons', s)]) expect([r.statusCode, json(r).error]).toEqual([409, 'images-off']);
  });

  it('a folder outside the allowed areas or one that is missing is not saved', async () => {
    const { app } = await make(env, { browseRoots: [env.cfgDir] });
    const s = await setup(app);
    for (const icons of [env.dir, path.join(env.cfgDir, 'missing')]) {
      expect(json(await put(app, '/api/settings', { imageDirs: { icons, images: '' } }, authed(s))), icons).toMatchObject({ error: 'validation', field: 'icons' });
    }
    expect(json(await get(app, '/api/settings', s)).imageDirs).toEqual({ icons: '', images: '' });
  });

  it('a link out of the folder is neither read, overwritten nor deleted', async (ctx) => {
    const { app, s, icons } = await local();
    const outside = path.join(env.dir, 'secret.png');
    await writeFile(outside, 'secret');
    await linkOrSkip(ctx, outside, path.join(icons, 'link.png'));
    expect((await get(app, '/api/images/icons/link.png', s)).statusCode).toBe(403);
    expect((await upload(app, s, 'icons/link.png?overwrite=1')).statusCode).toBe(403);
    expect((await app.inject({ method: 'DELETE', url: '/api/images/icons/link.png', headers: authed(s) })).statusCode).toBe(403);
    expect(await readFile(outside, 'utf8')).toBe('secret');
  });

  it('settings from before load without picture folders, saved ones survive a restart and other changes', async () => {
    const { app, s, icons, images, data } = await local();
    await put(app, '/api/settings', { backups: { keep: 7 } }, authed(s));
    expect((await new SettingsStore(data).load()).imageDirs).toEqual({ icons, images });
    await data.writeJson('settings.json', { backups: { keep: 7 } });
    expect((await new SettingsStore(data).load()).imageDirs).toEqual({ icons: '', images: '' });
  });
});
