import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FetchLike } from '../src/catalog-update';
import { ReleaseCheck } from '../src/release-check';
import { authed, get, json, make, post, put, setup, useTempEnv } from './helpers/app';

const env = useTempEnv();
afterEach(() => { vi.useRealTimers(); });

const rel = (tag: string, over = {}) => ({ tag_name: tag, body: `# ${tag}\n\nText`, draft: false, prerelease: false, assets: [{}], ...over });

/** GitHub as `state` says: a status other than 200 fails */
async function start(body: unknown = [rel('v1.0.1'), rel('v1.0.0')]) {
  const calls: string[] = [], lines: string[] = [];
  const state = { status: 200, text: typeof body === 'string' ? body : JSON.stringify(body) };
  const fetch: FetchLike = async (url) => { calls.push(url); return { ok: state.status === 200, status: state.status, text: async () => state.text }; };
  const m = await make(env, {}, { fetch, lines });
  const s = await setup(m.app);
  const view = async () => json(await get(m.app, '/api/release', s));
  const check = async () => json(await post(m.app, '/api/release/check', {}, authed(s)));
  const auto = async (autoCheck: unknown) => put(m.app, '/api/release', { autoCheck }, authed(s));
  /* Without the routes: days pass in some tests, and the session would run out */
  const direct = new ReleaseCheck(m.data, fetch, m.log.part('server'));
  return { ...m, s, calls, lines, state, view, check, auto, direct };
}
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);
const HOUR = 3600 * 1000;

describe('newer versions of YAHEY!', () => {
  it('needs a login, changes also the CSRF token', async () => {
    const { app, s, calls } = await start();
    for (const [method, url] of [['GET', '/api/release'], ['PUT', '/api/release'], ['POST', '/api/release/check']] as const) {
      expect((await app.inject({ method, url })).statusCode, `${method} ${url}`).toBe(401);
      if (method !== 'GET') expect((await app.inject({ method, url, headers: { cookie: s.cookie }, payload: { autoCheck: true } })).statusCode, `${url} without CSRF`).toBe(403);
    }
    expect(calls).toEqual([]);
  });

  it('asks nobody before the user agreed, nor after a no', async () => {
    const { view, auto, calls } = await start();
    expect(await view()).toEqual({ autoCheck: null, checkedAt: null, failed: false, releases: [] });
    expect((await auto('yes')).statusCode).toBe(400);
    expect(json(await auto(false)).autoCheck).toBe(false);
    await view();
    expect(calls).toEqual([]);
  });

  it('after a yes asks at once, then once a day, and stops when switched off', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { direct, calls } = await start();
    expect(await direct.setAutoCheck(true)).toMatchObject({ autoCheck: true, failed: false, releases: [{ version: '1.0.1', notes: '# v1.0.1\n\nText' }, { version: '1.0.0' }] });
    expect(calls).toEqual(['https://api.github.com/repos/thorli/yahey/releases?per_page=30']);
    later(23 * HOUR); await direct.view();
    expect(calls).toHaveLength(1);
    later(2 * HOUR); await direct.view();
    expect(calls).toHaveLength(2);
    later(-48 * HOUR); await direct.view(); // the clock was wrong before
    expect(calls).toHaveLength(3);
    await direct.setAutoCheck(false); later(100 * HOUR); await direct.view();
    expect(calls).toHaveLength(3);
  });

  it('"Check now" works without the daily check and does not switch it on', async () => {
    const { check, calls } = await start();
    expect(await check()).toMatchObject({ autoCheck: null, failed: false, releases: [{ version: '1.0.1' }, { version: '1.0.0' }] });
    expect(calls).toHaveLength(1);
  });

  it('an answer and a switch at the same time keep each other', async () => {
    const { direct } = await start();
    await Promise.all([direct.check(), direct.setAutoCheck(false)]);
    expect(await direct.view()).toMatchObject({ autoCheck: false, releases: [{ version: '1.0.1' }, { version: '1.0.0' }] });
  });

  it('takes only finished releases with image files, and shortens long notes', async () => {
    const { check } = await start([rel('v2.0.0', { draft: true }), rel('v2.0.1', { prerelease: true }), rel('v2.0.2-beta.1'), rel('nightly'), rel('v2.0.3', { assets: [] }), rel('v2.0.4', { body: null }), null, 7, {},
      rel('1.2.3', { body: `a\u0007b\r\n${'x'.repeat(30000)}` })]);
    const { releases } = await check();
    expect(releases.map((r: { version: string }) => r.version)).toEqual(['1.2.3']);
    expect(releases[0].notes.startsWith('ab\r\nx')).toBe(true);
    expect(releases[0].notes).toHaveLength(20000);
  });

  it('a failure keeps what is known, warns once and waits an hour', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { direct, calls, state, lines } = await start();
    const before = await direct.setAutoCheck(true);
    state.status = 404; later(25 * HOUR);
    expect(await direct.view()).toEqual({ ...before, failed: true });
    await direct.view(); later(50 * 60 * 1000); await direct.view();
    expect(calls).toHaveLength(2);
    later(20 * 60 * 1000); await direct.view();
    expect(calls).toHaveLength(3);
    expect(lines.filter((l) => l.includes('new YAHEY! version failed: HTTP 404'))).toHaveLength(1);
    state.status = 200;
    expect((await direct.check()).failed).toBe(false);
  });

  it.each([['{"message":"secret text"}'], ['<html>secret text'], ['x'.repeat(2 * 1024 * 1024 + 1)]])('an unexpected answer changes nothing and stays out of the log', async (text) => {
    const { check, state, lines } = await start();
    const before = await check();
    state.text = text;
    expect(await check()).toEqual({ ...before, failed: true });
    expect(lines.join('\n')).not.toContain('secret');
  });

  it('calls at the same time share one request', async () => {
    const { check, calls } = await start();
    await Promise.all([check(), check()]);
    expect(calls).toHaveLength(1);
  });
});
