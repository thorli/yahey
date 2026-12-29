import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { authed, get, json, make, post, put, setup, useTempEnv } from './helpers/app';

const env = useTempEnv();
const look = { settings: { theme: 'dark', useEqualHeights: true }, background: { image: `data:image/png;base64,${'A'.repeat(5000)}` }, customCss: '.a {}\n' };

async function start() {
  const m = await make(env);
  const s = await setup(m.app);
  const h = authed(s);
  const add = (name: string) => post(m.app, '/api/templates', { name, look }, h);
  const names = async () => json(await get(m.app, '/api/templates', s)).templates.map((x: { name: string }) => x.name);
  const del = (id: string) => m.app.inject({ method: 'DELETE', url: `/api/templates/${id}`, headers: h });
  return { ...m, s, h, add, names, del };
}

describe('own design templates', () => {
  it('need a login, changes also the CSRF token', async () => {
    const { app, s } = await start();
    const url = '/api/templates/11111111-1111-4111-8111-111111111111';
    for (const [method, u] of [['GET', '/api/templates'], ['POST', '/api/templates'], ['PUT', url], ['DELETE', url]] as const) {
      const payload = method === 'POST' || method === 'PUT' ? { name: 'x', look } : undefined;
      expect((await app.inject({ method, url: u, payload })).statusCode, `${method} ${u}`).toBe(401);
      if (method !== 'GET') expect((await app.inject({ method, url: u, payload, headers: { cookie: s.cookie } })).statusCode, `${method} ${u}`).toBe(403);
    }
  });

  it('are saved, renamed, overwritten and deleted', async () => {
    const { app, h, add, names, del } = await start();
    const a = json(await add(' Winter ')).template;
    expect(a).toMatchObject({ name: 'Winter', look });
    await add('Light');
    expect(await names()).toEqual(['Light', 'Winter']);
    const url = `/api/templates/${a.id}`;
    expect(json(await put(app, url, { name: 'Snow' }, h)).template).toEqual({ id: a.id, name: 'Snow', look });
    const next = { settings: {}, background: {} };
    expect(json(await put(app, url, { look: next }, h)).template).toEqual({ id: a.id, name: 'Snow', look: next });
    expect((await del(a.id)).statusCode).toBe(200);
    expect(await names()).toEqual(['Light']);
    expect((await del(a.id)).statusCode).toBe(404);
    expect((await put(app, url, { name: 'Gone' }, h)).statusCode).toBe(404);
  });

  it('refuse an empty name and one that is taken, also when two windows save at once', async () => {
    const { app, h, add, names } = await start();
    const both = await Promise.all([add('Winter'), add('winter'), add('  ')]);
    expect(both.map((r) => r.statusCode)).toEqual([200, 409, 409]);
    expect(json(both[1]).error).toBe('template-name');
    const id = json(both[0]).template.id;
    expect((await put(app, `/api/templates/${id}`, { name: 'WINTER' }, h)).statusCode).toBe(200); // its own name
    expect(await names()).toEqual(['WINTER']);
  });

  it('end at a limit, and a damaged file is not overwritten', async () => {
    const { add } = await start();
    const file = path.join(env.dir, 'data', 'templates.json');
    await add('First');
    const { templates: [one] } = JSON.parse(await readFile(file, 'utf8'));
    await writeFile(file, JSON.stringify({ templates: Array.from({ length: 100 }, (_, i) => ({ ...one, id: String(i), name: `T${i}` })) }));
    expect(json(await add('Too many')).error).toBe('template-limit');
    await writeFile(file, '{ damaged');
    expect((await add('Next')).statusCode).toBe(500);
    expect(await readFile(file, 'utf8')).toBe('{ damaged');
  });
});
