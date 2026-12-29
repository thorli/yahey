import { readFile, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { BackupStore } from '../src/backups';
import { sha256 } from '../src/fsutil';
import { PW, authed, cookieOf, get, json, make, post, put, setup, useTempEnv } from './helpers/app';

const env = useTempEnv();
const live = (name: string) => readFile(path.join(env.cfgDir, name), 'utf8');
const del = (app: any, url: string, s: any) => app.inject({ method: 'DELETE', url, headers: authed(s) });

const V1 = '# v1\n- A:\n    - x:\n        href: 1   # eins\n';
const V2 = '# v2\n- A:\n    - x:\n        href: 2\n';

async function start() {
  await writeFile(path.join(env.cfgDir, 'services.yaml'), V1);
  const m = await make(env);
  const s = await setup(m.app);
  const store = new BackupStore(m.data);
  return { ...m, s, store };
}

describe('access protection', () => {
  it('all backup routes require login, changes also the CSRF token', async () => {
    const { app, s } = await start();
    const id = '20260101-000000-000';
    for (const [m, u] of [['GET', '/api/backups'], ['GET', `/api/backups/${id}`], ['POST', '/api/backups'], ['POST', `/api/backups/${id}/restore`], ['DELETE', `/api/backups/${id}`]] as const) {
      expect((await app.inject({ method: m, url: u, payload: m === 'POST' ? {} : undefined })).statusCode, `${m} ${u}`).toBe(401);
    }
    for (const [m, u] of [['POST', '/api/backups'], ['POST', `/api/backups/${id}/restore`], ['DELETE', `/api/backups/${id}`]] as const) {
      expect((await app.inject({ method: m, url: u, payload: m === 'POST' ? {} : undefined, headers: { cookie: s.cookie } })).statusCode, `${m} ${u} ohne CSRF`).toBe(403);
    }
  });

  it('ids with path tricks are rejected', async () => {
    const { app, s } = await start();
    for (const bad of ['..', '%2e%2e', 'abc', '20260101-000000-00', '..%2F..%2Fsettings.json']) {
      expect((await get(app, `/api/backups/${bad}`, s)).statusCode, bad).toBeGreaterThanOrEqual(400);
      expect((await app.inject({ method: 'POST', url: `/api/backups/${bad}/restore`, headers: authed(s) })).statusCode, bad).toBeGreaterThanOrEqual(400);
      expect((await del(app, `/api/backups/${bad}`, s)).statusCode, bad).toBeGreaterThanOrEqual(400);
    }
  });
});

describe('rotation', () => {
  const FILES = [{ name: 'services.yaml', text: V1 }];
  it('never deletes the set that was just made, even when the clock is behind', async () => {
    const { store } = await start();
    const older = await store.create(FILES, 'auto');
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now - 86_400_000);
    const made = await store.create(FILES, 'auto').finally(() => clock.mockRestore());
    expect(await store.rotate(1, undefined, made.id)).toEqual([older.id]);
    expect((await store.list()).map((m) => m.id)).toEqual([made.id]);
  });

  it('leaves the sets of another config folder alone and says where a set comes from', async () => {
    const { app, s, store } = await start();
    const old = await store.create(FILES, 'auto'); // from a version that did not know the place
    const other = await store.create(FILES, 'auto', undefined, '["pi",22,"/other"]');
    const publish = async (gen: string, base: string) => json(await post(app, '/api/publish', { files: { 'services.yaml': { gen } }, baseHashes: { 'services.yaml': sha256(base) } }, authed(s)));
    await put(app, '/api/settings', { backups: { keep: 1 } }, authed(s));
    const r = await publish(V2, V1);
    expect(r.removedBackups).toEqual([old.id]);
    const list = json(await get(app, '/api/backups', s)).backups;
    expect(list.map((m: any) => [m.id, m.place])).toEqual(expect.arrayContaining([[other.id, '["pi",22,"/other"]'], [r.backup, JSON.stringify([env.cfgDir])]]));
  });
});

describe('list, manual backup, delete', () => {
  it('a backup that fails halfway leaves nothing behind', async () => {
    const { data, store } = await start();
    data.writeJson = async () => { throw new Error('disk full'); };
    await expect(store.create([{ name: 'services.yaml', text: V1 }], 'auto')).rejects.toThrow('disk full');
    expect(await data.listNames('backups')).toEqual([]);
  });

  it('a manual backup contains the live state, shows up in the list and can be read and deleted', async () => {
    const { app, s } = await start();
    const r = await post(app, '/api/backups', { label: 'vor dem Umbau' }, authed(s));
    expect(r.statusCode).toBe(200);
    const b = json(r).backup;
    expect(b).toMatchObject({ kind: 'manual', label: 'vor dem Umbau' });
    const list = json(await get(app, '/api/backups', s));
    expect(list.keep).toBe(5);
    expect(list.backups.map((m: { id: string }) => m.id)).toEqual([b.id]);
    const one = json(await get(app, `/api/backups/${b.id}`, s));
    expect(one.files).toEqual([{ name: 'services.yaml', text: V1 }]);
    expect((await del(app, `/api/backups/${b.id}`, s)).statusCode).toBe(200);
    expect((await del(app, `/api/backups/${b.id}`, s)).statusCode).toBe(404);
    expect(json(await get(app, '/api/backups', s)).backups).toEqual([]);
  });

  it('refuses a 51st manual backup, automatic ones are not affected', async () => {
    const { app, s } = await start();
    for (let i = 0; i < 50; i++) expect((await post(app, '/api/backups', { label: `b${i}` }, authed(s))).statusCode).toBe(200);
    const over = await post(app, '/api/backups', {}, authed(s));
    expect(over.statusCode).toBe(409);
    expect(json(over)).toMatchObject({ error: 'backup-limit' });
    const first = json(await get(app, '/api/backups', s)).backups.at(-1).id as string;
    expect((await del(app, `/api/backups/${first}`, s)).statusCode).toBe(200);
    expect((await post(app, '/api/backups', {}, authed(s))).statusCode).toBe(200);
  });

  it('an unknown but well-formed id gives 404', async () => {
    const { app, s } = await start();
    expect((await get(app, '/api/backups/20260101-000000-000', s)).statusCode).toBe(404);
    expect((await post(app, '/api/backups/20260101-000000-000/restore', {}, authed(s))).statusCode).toBe(404);
  });
});

describe('restore', () => {
  it('restores byte for byte, creates a backup set beforehand and discards the draft', async () => {
    const { app, s, store } = await start();
    const b = json(await post(app, '/api/backups', {}, authed(s))).backup;
    await writeFile(path.join(env.cfgDir, 'services.yaml'), V2);
    await put(app, '/api/draft', { cfg: {}, baseHashes: {} }, authed(s));

    const res = await post(app, `/api/backups/${b.id}/restore`, {}, authed(s));
    expect(res.statusCode).toBe(200);
    const r = json(res);
    expect(r).toMatchObject({ restored: ['services.yaml'], removed: [], unchanged: [] });
    expect(await live('services.yaml')).toBe(V1);

    const safety = await store.read(r.safety);
    expect(safety!.meta.kind).toBe('restore');
    expect(safety!.files).toEqual([{ name: 'services.yaml', text: V2 }]);
    expect(json(await get(app, '/api/draft', s)).draft).toBeNull();
  });

  it('files that are already equal are not rewritten', async () => {
    const { app, s } = await start();
    await writeFile(path.join(env.cfgDir, 'settings.yaml'), 'title: A\n');
    const b = json(await post(app, '/api/backups', {}, authed(s))).backup;
    await writeFile(path.join(env.cfgDir, 'services.yaml'), V2);
    const old = new Date('2020-01-01T00:00:00Z');
    await utimes(path.join(env.cfgDir, 'settings.yaml'), old, old);
    const r = json(await post(app, `/api/backups/${b.id}/restore`, {}, authed(s)));
    expect(r).toMatchObject({ restored: ['services.yaml'], unchanged: ['settings.yaml'] });
    expect((await stat(path.join(env.cfgDir, 'settings.yaml'))).mtime.getTime()).toBe(old.getTime());
  });

  it('files the backup does not know are deleted; missing ones come back', async () => {
    const { app, s } = await start();
    const b = json(await post(app, '/api/backups', {}, authed(s))).backup;
    await writeFile(path.join(env.cfgDir, 'custom.css'), 'body{}\n');
    const r = json(await post(app, `/api/backups/${b.id}/restore`, {}, authed(s)));
    expect(r.removed).toEqual(['custom.css']);
    expect(await readdir(env.cfgDir)).toEqual(['services.yaml']);
    const b2 = json(await post(app, '/api/backups', {}, authed(s))).backup;
    await writeFile(path.join(env.cfgDir, 'services.yaml'), V2);
    await post(app, `/api/backups/${b2.id}/restore`, {}, authed(s));
    expect(await live('services.yaml')).toBe(V1);
  });

  it('a set with a missing file is not restored, and a damaged set does not hide the others', async () => {
    const { app, s, log } = await start();
    const dir = (id: string) => path.join(env.dir, 'data', 'backups', id);
    const good = json(await post(app, '/api/backups', {}, authed(s))).backup;
    await new Promise((r) => setTimeout(r, 5));
    const bad = json(await post(app, '/api/backups', {}, authed(s))).backup;
    await rm(path.join(dir(bad.id), 'services.yaml'));
    const damaged = { error: 'backup-damaged', message: `Backup ${bad.id} is damaged: services.yaml is missing or was changed` };
    expect(json(await post(app, `/api/backups/${bad.id}/restore`, {}, authed(s)))).toEqual(damaged);
    await writeFile(path.join(dir(bad.id), 'services.yaml'), 'changed');
    expect(json(await get(app, `/api/backups/${bad.id}`, s))).toEqual(damaged);
    expect(await live('services.yaml')).toBe(V1);
    await writeFile(path.join(dir(bad.id), 'meta.json'), '{ broken');
    expect(json(await get(app, '/api/backups', s)).backups.map((b: { id: string }) => b.id)).toEqual([good.id]);
    await get(app, '/api/backups', s);
    expect(log.entries().filter((e) => e.msg.includes(`${bad.id} is not listed`))).toHaveLength(1);
    expect((await del(app, `/api/backups/${bad.id}`, s)).statusCode).toBe(200);
  });

  it('Windows line endings and umlauts stay unchanged', async () => {
    const { app, s, store } = await start();
    const text = '- Größe:\r\n    - ü:\r\n        href: 1\r\n';
    await writeFile(path.join(env.cfgDir, 'services.yaml'), text);
    const b = json(await post(app, '/api/backups', {}, authed(s))).backup;
    await writeFile(path.join(env.cfgDir, 'services.yaml'), V2);
    await post(app, `/api/backups/${b.id}/restore`, {}, authed(s));
    expect(sha256(await live('services.yaml'))).toBe(sha256(text));
    void store;
  });

  it('write error: what was already changed is rolled back, error reported', async () => {
    const { app, s, connections } = await start();
    await writeFile(path.join(env.cfgDir, 'settings.yaml'), 'title: A\n');
    const b = json(await post(app, '/api/backups', {}, authed(s))).backup;
    await writeFile(path.join(env.cfgDir, 'services.yaml'), V2);
    await writeFile(path.join(env.cfgDir, 'settings.yaml'), 'title: B\n');
    const st = connections.store()!;
    const orig = st.write.bind(st);
    let calls = 0;
    st.write = async (n, t) => { if (n === 'settings.yaml' && t === 'title: A\n') { calls++; throw new Error('Platte voll'); } return orig(n, t); };
    const res = await post(app, `/api/backups/${b.id}/restore`, {}, authed(s));
    expect(res.statusCode).toBe(500);
    expect(json(res)).toMatchObject({ error: 'publish-failed', rolledBack: true });
    expect(calls).toBe(1);
    expect(await live('services.yaml')).toBe(V2);
    expect(await live('settings.yaml')).toBe('title: B\n');
  });

  it('restoring and publishing never run at the same time', async () => {
    const { app, s } = await start();
    const b = json(await post(app, '/api/backups', {}, authed(s))).backup;
    const h = sha256(V1);
    const [a, c] = await Promise.all([
      post(app, `/api/backups/${b.id}/restore`, {}, authed(s)),
      post(app, '/api/publish', { files: { 'services.yaml': { gen: V2 } }, baseHashes: { 'services.yaml': h } }, authed(s)),
    ]);
    expect([a.statusCode, c.statusCode].every((x) => x === 200 || x === 409)).toBe(true);
    expect([V1, V2]).toContain(await live('services.yaml'));
  });
});

describe('rotation', () => {
  it('manual sets stay, backup sets made before restoring count', async () => {
    const { app, s, store } = await start();
    expect((await put(app, '/api/settings', { backups: { keep: 1 } }, authed(s))).statusCode).toBe(200);
    const manual = json(await post(app, '/api/backups', { label: 'bleibt' }, authed(s))).backup;
    await writeFile(path.join(env.cfgDir, 'services.yaml'), V2);
    const r1 = json(await post(app, `/api/backups/${manual.id}/restore`, {}, authed(s)));
    await writeFile(path.join(env.cfgDir, 'services.yaml'), V2);
    const r2 = json(await post(app, `/api/backups/${manual.id}/restore`, {}, authed(s)));
    expect(r2.removedBackups).toEqual([r1.safety]);
    const ids = (await store.list()).map((m) => m.id);
    expect(ids).toContain(manual.id);
    expect(ids).toContain(r2.safety);
    expect(ids).not.toContain(r1.safety);
  });
});

describe('change account', () => {
  it('after the change a new CSRF token applies; the old one is rejected, the new one works', async () => {
    const { app, s } = await start();
    const res = await post(app, '/api/account', { currentPassword: PW, newUsername: 'neu', newPassword: 'ein ganz anderes langes passwort' }, authed(s));
    expect(res.statusCode).toBe(200);
    const body = json(res);
    const c = cookieOf(res)!;
    const fresh = { cookie: `${c.name}=${c.value}`, 'x-hpe-csrf': body.csrf as string };
    expect(body.csrf).not.toBe(s.csrf);
    expect(body.user.name).toBe('neu');
    expect((await post(app, '/api/backups', {}, fresh)).statusCode).toBe(200);
    expect((await post(app, '/api/backups', {}, authed(s))).statusCode).toBe(401); // old session has ended
  });
});

describe('connection status', () => {
  it('requires login, reports ok and a problem for a missing folder', async () => {
    const { app, s, connections } = await start();
    expect((await app.inject({ url: '/api/connection/status' })).statusCode).toBe(401);
    expect(json(await get(app, '/api/connection/status', s))).toEqual({ ok: true });
    const st = connections.store()!;
    st.read = async () => { throw new Error('Ordner nicht gefunden'); };
    expect(json(await get(app, '/api/connection/status', s))).toMatchObject({ ok: false, reason: 'unreachable' });
  });
});
