import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BackupStore } from '../src/backups';
import { sha256 } from '../src/fsutil';
import { PW, authed, cookieOf, get, json, make, post, put, setup, useTempEnv } from './helpers/app';

const env = useTempEnv();

const LIVE = '# Meine Dienste\n- Netz:\n    # Router\n    - Fritz:\n        href: http://a   # alt\n        weight: 3\n\n    - NAS:\n        href: http://b\n';
const BASE = '- Netz:\n    - Fritz:\n        href: http://a\n\n    - NAS:\n        href: http://b\n';
const GEN = BASE.replace('http://a', 'http://neu');
const h = (t: string) => sha256(t);
const live = (name: string) => readFile(path.join(env.cfgDir, name), 'utf8');

async function start() {
  await writeFile(path.join(env.cfgDir, 'services.yaml'), LIVE);
  const m = await make(env);
  const s = await setup(m.app);
  const publish = (body: object) => post(m.app, '/api/publish', body, authed(s));
  const body = (over: object = {}) => ({ files: { 'services.yaml': { gen: GEN, base: BASE } }, baseHashes: { 'services.yaml': h(LIVE) }, ...over });
  return { ...m, s, publish, body };
}

describe('files homepage could not load', () => {
  it('a live file that cannot be read is not overwritten, only repaired by hand', async () => {
    const { publish } = await start();
    const broken = '- Netz:\n    - NAS:\n        description: foo: bar\n';
    await writeFile(path.join(env.cfgDir, 'services.yaml'), broken);
    for (const force of [false, true]) {
      const r = await publish({ files: { 'services.yaml': { gen: GEN, base: '[]' } }, baseHashes: { 'services.yaml': h(broken) }, force });
      expect(r.statusCode).toBe(400);
      expect(json(r).message).toMatch(/services\.yaml.*cannot be read.*line 3.*not overwritten/);
    }
    expect(await live('services.yaml')).toBe(broken);
    const fixed = broken.replace('foo: bar', '"foo: bar"');
    expect((await publish({ files: { 'services.yaml': { gen: '[]', base: '[]', text: fixed } }, baseHashes: { 'services.yaml': h(broken) } })).statusCode).toBe(200);
    expect(await live('services.yaml')).toBe(fixed);
  });

  it.each(['- X:\n', '- X\n', 'a: b\n', '- X:\n    - Y:\n        href: !secret z\n'])('refuses %j typed by hand', async (text) => {
    const { publish } = await start();
    const r = await publish({ files: { 'services.yaml': { gen: BASE, base: BASE, text } }, baseHashes: { 'services.yaml': h(LIVE) } });
    expect(r.statusCode).toBe(400);
    expect(await live('services.yaml')).toBe(LIVE);
  });

  it('takes a custom.css of several megabytes, without a login not even a byte of it', async () => {
    const { app, publish } = await start();
    const gen = '/* x */\n'.repeat(400_000);
    expect((await publish({ files: { 'custom.css': { gen } }, baseHashes: { 'custom.css': null } })).statusCode).toBe(200);
    expect((await post(app, '/api/publish', { files: { 'custom.css': { gen } }, baseHashes: {} }, {})).statusCode).toBe(401);
  });
});

describe('draft', () => {
  it('saves, reads, survives a restart and can be discarded', async () => {
    const { app, s } = await start();
    expect(json(await get(app, '/api/draft', s)).draft).toBeNull();
    const put1 = await put(app, '/api/draft', { cfg: { a: 1 }, baseHashes: { 'services.yaml': 'x', 'widgets.yaml': null } }, authed(s));
    expect(put1.statusCode).toBe(200);
    const again = await make(env); // gleiche Datenablage = Neustart des Servers
    const login = await post(again.app, '/api/login', { username: 'admin', password: PW });
    const c = cookieOf(login)!;
    const d = json(await get(again.app, '/api/draft', { cookie: `${c.name}=${c.value}` })).draft;
    expect(d).toMatchObject({ cfg: { a: 1 }, baseHashes: { 'services.yaml': 'x', 'widgets.yaml': null } });
    expect((await app.inject({ method: 'DELETE', url: '/api/draft', headers: authed(s) })).statusCode).toBe(200);
    expect(json(await get(app, '/api/draft', s)).draft).toBeNull();
  });

  it('a second window cannot overwrite a draft it has not seen (409 draft-conflict)', async () => {
    const { app, s } = await start();
    const save = (cfg: object, expect?: string | null) => put(app, '/api/draft', { cfg, baseHashes: {}, ...(expect === undefined ? {} : { expect }) }, authed(s));
    const first = await save({ a: 1 }, null);
    expect(first.statusCode).toBe(200);
    const stamp = json(first).savedAt as string;
    // window B did not see the draft (expects none): refused, draft unchanged
    const clash = await save({ b: 2 }, null);
    expect(clash.statusCode).toBe(409);
    expect(json(clash)).toMatchObject({ error: 'draft-conflict' });
    expect(json(await get(app, '/api/draft', s)).draft.cfg).toEqual({ a: 1 });
    // window A saves again with the stamp it knows
    expect((await save({ a: 2 }, stamp)).statusCode).toBe(200);
    // a stale stamp is refused as well, and so is saving after the draft was removed elsewhere
    expect((await save({ a: 3 }, stamp)).statusCode).toBe(409);
    await app.inject({ method: 'DELETE', url: '/api/draft', headers: authed(s) });
    expect((await save({ a: 4 }, stamp)).statusCode).toBe(409);
  });

  it('removing the draft with a stale stamp is refused, with the current one it works', async () => {
    const { app, s } = await start();
    const first = json(await put(app, '/api/draft', { cfg: { a: 1 }, baseHashes: {} }, authed(s))).savedAt as string;
    const second = json(await put(app, '/api/draft', { cfg: { a: 2 }, baseHashes: {}, expect: first }, authed(s))).savedAt as string;
    const del = (q = '') => app.inject({ method: 'DELETE', url: `/api/draft${q}`, headers: authed(s) });
    const stale = await del(`?expect=${encodeURIComponent(first)}`);
    expect(stale.statusCode).toBe(409);
    expect(json(stale)).toMatchObject({ error: 'draft-conflict' });
    expect(json(await get(app, '/api/draft', s)).draft.cfg).toEqual({ a: 2 });
    expect((await del(`?expect=${encodeURIComponent(second)}`)).statusCode).toBe(200);
    expect(json(await get(app, '/api/draft', s)).draft).toBeNull();
  });

  it('requires login and CSRF token', async () => {
    const { app, s } = await start();
    expect((await app.inject({ url: '/api/draft' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'PUT', url: '/api/draft', payload: { cfg: {}, baseHashes: {} }, headers: { cookie: s.cookie } })).statusCode).toBe(403);
  });

  it('rejects invalid bodies', async () => {
    const { app, s } = await start();
    expect((await put(app, '/api/draft', { cfg: 'text', baseHashes: {} }, authed(s))).statusCode).toBe(400);
    expect((await put(app, '/api/draft', { cfg: {}, baseHashes: { a: 5 } }, authed(s))).statusCode).toBe(400);
  });
});

describe('publishing', () => {
  it('writes only the change, comments and unknown keys stay, the backup contains the old state', async () => {
    const { publish, body } = await start();
    const res = await publish(body());
    expect(res.statusCode).toBe(200);
    const r = json(res);
    expect(r.written.map((w: { name: string }) => w.name)).toEqual(['services.yaml']);
    expect(r.written[0].preserved).toBe(true);
    expect(await live('services.yaml')).toBe(LIVE.replace('http://a   # alt', 'http://neu   # alt'));
    expect(r.written[0].hash).toBe(h(await live('services.yaml')));
    expect(r.backup).toMatch(/^\d{8}-\d{6}-\d{3}$/);
  });

  it('the backup set contains the state before writing', async () => {
    const { publish, body, data } = await start();
    await writeFile(path.join(env.cfgDir, 'widgets.yaml'), '- logo:\n');
    const r = json(await publish(body()));
    const saved = await new BackupStore(data).read(r.backup);
    expect(saved!.meta.kind).toBe('auto');
    expect(saved!.files.find((f) => f.name === 'services.yaml')!.text).toBe(LIVE);
    expect(saved!.files.find((f) => f.name === 'widgets.yaml')!.text).toBe('- logo:\n');
  });

  it('unchanged files stay untouched, without a change there is neither a write nor a backup', async () => {
    const { publish, body, data } = await start();
    const res = json(await publish(body({ files: { 'services.yaml': { gen: BASE, base: BASE } } })));
    expect(res).toMatchObject({ written: [], unchanged: ['services.yaml'], backup: null });
    expect(await live('services.yaml')).toBe(LIVE);
    expect(await new BackupStore(data).list()).toEqual([]);
  });

  it('reports a conflict if the file was changed outside, and writes nothing', async () => {
    const { app, s, publish, body, data } = await start();
    await put(app, '/api/draft', { cfg: { mine: 1 }, baseHashes: {} }, authed(s));
    await writeFile(path.join(env.cfgDir, 'services.yaml'), LIVE + '# extern\n');
    const res = await publish(body());
    expect(json(await get(app, '/api/draft', s)).draft.cfg).toEqual({ mine: 1 });
    expect(res.statusCode).toBe(409);
    expect(json(res)).toMatchObject({ error: 'conflict', files: ['services.yaml'] });
    expect(await live('services.yaml')).toBe(LIVE + '# extern\n');
    expect(await new BackupStore(data).list()).toEqual([]);
  });

  it('with ids a new entry next to a deleted one does not take over its unknown keys', async () => {
    const { publish, body } = await start();
    const gen = BASE.replace('Fritz', 'Neu').replace('http://a', 'http://neu');
    const files = (ids: object) => ({ files: { 'services.yaml': { gen, base: BASE, ids } } });
    expect((await publish(body(files({ base: [['g', 1]], gen: [] })))).statusCode).toBe(400);
    const res = await publish(body(files({ base: [['g', 'f', 'n']], gen: [['g', 'x', 'n']] })));
    expect(res.statusCode).toBe(200);
    expect(await live('services.yaml')).toContain('http://neu');
    expect(await live('services.yaml')).not.toContain('weight');
  });

  it('with force it is published anyway, the external change is preserved thanks to the merge', async () => {
    const { publish, body } = await start();
    await writeFile(path.join(env.cfgDir, 'services.yaml'), LIVE + '# extern\n');
    const res = await publish(body({ force: true }));
    expect(res.statusCode).toBe(200);
    expect(await live('services.yaml')).toBe((LIVE + '# extern\n').replace('http://a   # alt', 'http://neu   # alt'));
  });

  it('new file: conflict if it exists in the meantime; an empty new file is not created', async () => {
    const { publish } = await start();
    const empty = await publish({ files: { 'widgets.yaml': { gen: '---\n# widgets.yaml\n\n[]' } }, baseHashes: { 'widgets.yaml': null } });
    expect(json(empty)).toMatchObject({ written: [], unchanged: ['widgets.yaml'] });
    await writeFile(path.join(env.cfgDir, 'widgets.yaml'), '- logo:\n');
    const clash = await publish({ files: { 'widgets.yaml': { gen: '- greeting:\n' } }, baseHashes: { 'widgets.yaml': null } });
    expect(clash.statusCode).toBe(409);
    const ok = await publish({ files: { 'custom.css': { gen: 'body{}\n' } }, baseHashes: { 'custom.css': null } });
    expect(json(ok).written[0].name).toBe('custom.css');
    expect(await live('custom.css')).toBe('body{}\n');
  });

  it('a file without base is replaced as a whole (no comment protection)', async () => {
    const { publish } = await start();
    const r = json(await publish({ files: { 'services.yaml': { gen: GEN } }, baseHashes: { 'services.yaml': h(LIVE) } }));
    expect(r.written[0].preserved).toBe(false);
    expect(await live('services.yaml')).toBe(GEN);
  });

  it('rejects unknown file names and paths', async () => {
    const { publish } = await start();
    for (const name of ['../x.yaml', 'secret.txt', '/etc/passwd']) {
      expect((await publish({ files: { [name]: { gen: 'x' } }, baseHashes: {} })).statusCode, name).toBe(400);
    }
  });

  it('write error: files already written are rolled back, error is reported, the draft stays', async () => {
    const { app, s, publish, connections } = await start();
    await put(app, '/api/draft', { cfg: { mine: 1 }, baseHashes: {} }, authed(s));
    await writeFile(path.join(env.cfgDir, 'settings.yaml'), 'title: Alt\n');
    const store = connections.store()!;
    const origWrite = store.write.bind(store);
    store.write = async (name, text) => { if (name === 'settings.yaml') throw new Error('Platte voll'); return origWrite(name, text); };
    const res = await publish({
      files: { 'services.yaml': { gen: GEN, base: BASE }, 'settings.yaml': { gen: 'title: Neu\n', base: 'title: Alt\n' } },
      baseHashes: { 'services.yaml': h(LIVE), 'settings.yaml': h('title: Alt\n') },
    });
    expect(res.statusCode).toBe(500);
    expect(json(res)).toMatchObject({ error: 'publish-failed', file: 'settings.yaml', rolledBack: true });
    expect(json(await get(app, '/api/draft', s)).draft.cfg).toEqual({ mine: 1 });
    expect(await live('services.yaml')).toBe(LIVE);
    expect(await live('settings.yaml')).toBe('title: Alt\n');
  });

  it('a write that fails after the file was replaced is rolled back too', async () => {
    const { publish, connections } = await start();
    await writeFile(path.join(env.cfgDir, 'settings.yaml'), 'title: Alt\n');
    const store = connections.store()!;
    const origWrite = store.write.bind(store);
    let fail = true;
    store.write = async (name, text) => { const r = await origWrite(name, text); if (name === 'settings.yaml' && fail) { fail = false; throw new Error('Verbindung weg'); } return r; };
    const res = await publish({ files: { 'settings.yaml': { gen: 'title: Neu\n', base: 'title: Alt\n' } }, baseHashes: { 'settings.yaml': h('title: Alt\n') } });
    expect(json(res)).toMatchObject({ error: 'publish-failed', rolledBack: true });
    expect(await live('settings.yaml')).toBe('title: Alt\n');
  });

  it('YAML that cannot be read back is refused and nothing is written', async () => {
    const { publish } = await start();
    const res = await publish({ files: { 'services.yaml': { gen: GEN, base: BASE }, 'widgets.yaml': { gen: '- a:\n    b: Server: x\n' } }, baseHashes: { 'services.yaml': h(LIVE), 'widgets.yaml': null } });
    expect(res.statusCode).toBe(400);
    expect(json(res).message).toContain('widgets.yaml');
    expect(await live('services.yaml')).toBe(LIVE);
  });

  it('write error: a file newly created in the process is removed again', async () => {
    const { publish, connections } = await start();
    await writeFile(path.join(env.cfgDir, 'settings.yaml'), 'title: Alt\n');
    const store = connections.store()!;
    const origWrite = store.write.bind(store);
    store.write = async (name, text) => { if (name === 'settings.yaml') throw new Error('Platte voll'); return origWrite(name, text); };
    const res = await publish({
      files: { 'custom.css': { gen: 'body{}\n' }, 'settings.yaml': { gen: 'title: Neu\n', base: 'title: Alt\n' } },
      baseHashes: { 'custom.css': null, 'settings.yaml': h('title: Alt\n') },
    });
    expect(json(res)).toMatchObject({ error: 'publish-failed', rolledBack: true });
    expect(await store.read('custom.css')).toBeNull();
  });

  it('publishing deletes the draft', async () => {
    const { app, s, publish, body } = await start();
    await put(app, '/api/draft', { cfg: {}, baseHashes: {} }, authed(s));
    await publish(body());
    expect(json(await get(app, '/api/draft', s)).draft).toBeNull();
  });
});

describe('backups and rotation', () => {
  it('keeps one set per publication, deletes the oldest beyond the count, manual ones do not count', async () => {
    const { app, s, publish, data } = await start();
    expect((await put(app, '/api/settings', { backups: { keep: 2 } }, authed(s))).statusCode).toBe(200);
    const store = new BackupStore(data);
    const manual = await store.create([{ name: 'services.yaml', text: 'x' }], 'manual', 'von Hand');
    let text = LIVE;
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) {
      const next = text.replace(/href: http:\/\/\S+( +# alt)?/, `href: http://v${i}$1`);
      const r = json(await publish({ files: { 'services.yaml': { gen: GEN.replace('http://neu', `http://v${i}`), base: BASE.replace('http://neu', 'http://x') } }, baseHashes: { 'services.yaml': h(text) } }));
      void next;
      expect(r.backup).toBeTruthy();
      ids.push(r.backup);
      text = await readFile(path.join(env.cfgDir, 'services.yaml'), 'utf8');
      if (i < 3) expect(r.removedBackups.length).toBe(i < 2 ? 0 : 1);
    }
    const list = await store.list();
    expect(list.filter((m) => m.kind === 'auto').map((m) => m.id)).toEqual([ids[3], ids[2]]);
    expect(list.some((m) => m.id === manual.id)).toBe(true);
  });

  it('ids are unique and protected against path tricks', async () => {
    const { data } = await start();
    const store = new BackupStore(data);
    const a = await store.create([{ name: 'services.yaml', text: 'a' }], 'manual');
    const b = await store.create([{ name: 'services.yaml', text: 'b' }], 'manual');
    expect(a.id).not.toBe(b.id);
    for (const bad of ['../x', '..', 'a/b', '']) { expect(await store.read(bad)).toBeNull(); expect(await store.remove(bad)).toBe(false); }
    expect(await store.remove(a.id)).toBe(true);
    expect((await store.list()).map((m) => m.id)).toEqual([b.id]);
  });
});

describe('drafts of another device', () => {
  it('publishing removes only the draft this window knows', async () => {
    const { app, s, publish } = await start();
    const save = async (cfg: object) => json(await put(app, '/api/draft', { cfg, baseHashes: {} }, authed(s))).savedAt as string;
    const draft = async () => json(await get(app, '/api/draft', s)).draft?.cfg ?? null;
    const css = (gen: string, baseHash: string | null, over: object) => publish({ files: { 'custom.css': { gen } }, baseHashes: { 'custom.css': baseHash }, ...over });
    const mine = await save({ from: 'pc' });
    await new Promise((r) => setTimeout(r, 5)); // the stamp has milliseconds
    const theirs = await save({ from: 'phone' });
    expect(json(await css('a{}', null, { draft: mine })).draftKept).toBe(true);
    expect(await draft()).toEqual({ from: 'phone' });
    expect(json(await css('b{}', h('a{}'), { draft: null })).draftKept).toBe(true); // a window that knows of no draft
    expect(await draft()).toEqual({ from: 'phone' });
    expect(json(await css('c{}', h('b{}'), { draft: theirs })).draftKept).toBe(false);
    expect(await draft()).toBeNull();
  });
});

describe('publishing a text that was edited by hand', () => {
  const TEXT = LIVE.replace('# Router', '# Router im Keller');
  const edited = (text: string, over: object = {}) => ({ files: { 'services.yaml': { gen: BASE, base: BASE, text } }, baseHashes: { 'services.yaml': h(LIVE) }, ...over });

  it('is written word for word, also when only a comment changed', async () => {
    const { publish } = await start();
    const r = await publish(edited(TEXT));
    expect(r.statusCode).toBe(200);
    expect(json(r)).toMatchObject({ written: [{ name: 'services.yaml', text: TEXT, preserved: true }], unchanged: [] });
    expect(await live('services.yaml')).toBe(TEXT);
  });
  it('unreadable text gives 400 and writes nothing', async () => {
    const { publish } = await start();
    expect((await publish(edited('- a: [\n'))).statusCode).toBe(400);
    expect(await live('services.yaml')).toBe(LIVE);
  });
  it('an outdated hash gives 409, with force the text replaces the file and a backup keeps the old one', async () => {
    const { publish } = await start();
    await writeFile(path.join(env.cfgDir, 'services.yaml'), LIVE + '# outside\n');
    expect((await publish(edited(TEXT))).statusCode).toBe(409);
    const r = await publish(edited(TEXT, { force: true }));
    expect(json(r).backup).toBeTruthy();
    expect(await live('services.yaml')).toBe(TEXT);
  });
  it('a new file with nothing but comments is written', async () => {
    const { publish } = await start();
    const r = await publish({ files: { 'proxmox.yaml': { gen: '{}', text: '# later\n' } }, baseHashes: { 'proxmox.yaml': null } });
    expect(json(r).written).toMatchObject([{ name: 'proxmox.yaml' }]);
    expect(await live('proxmox.yaml')).toBe('# later\n');
  });
  it('the same text is reported as unchanged', async () => {
    const { publish } = await start();
    expect(json(await publish(edited(LIVE)))).toMatchObject({ written: [], unchanged: ['services.yaml'] });
  });
});
