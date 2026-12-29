import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api, getState, messageOf, setUnauthorizedHandler } from '../src/api';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('api with an outdated token', () => {
  const answers = (authenticated: boolean) => {
    const sent: Array<[string, string | undefined]> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: { headers: Record<string, string> }) => {
      const token = init.headers['X-HPE-CSRF'];
      sent.push([url, token]);
      if (url === '/api/state') return new Response(JSON.stringify({ authenticated, csrf: authenticated ? 'new' : undefined }));
      return authenticated && token === 'new' ? new Response('{"ok":true}') : new Response('{"error":"csrf"}', { status: 403 });
    }));
    return sent;
  };
  afterEach(() => setUnauthorizedHandler(null));

  it('fetches the new token once and repeats the request', async () => {
    const sent = answers(true);
    expect(await api('/api/draft', { method: 'PUT', body: {} })).toEqual({ ok: true });
    expect(sent.map(([u]) => u)).toEqual(['/api/draft', '/api/state', '/api/draft']);
  });
  it('without a session it asks to sign in and does not repeat', async () => {
    const signIn = vi.fn(); setUnauthorizedHandler(signIn);
    const sent = answers(false);
    await expect(api('/api/draft', { method: 'PUT', body: {} })).rejects.toMatchObject({ code: 'csrf' });
    expect([sent.length, signIn.mock.calls.length]).toEqual([2, 1]);
  });
});

describe('api behind a proxy', () => {
  const answer = (status: number, body: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));

  it('a page with status 200 is no success', async () => {
    answer(200, '<html>Sign in</html>');
    await expect(api('/api/homepage/restart', { method: 'POST', body: {} })).rejects.toMatchObject({ status: 502, code: 'bad-response' });
  });
  it('an error without a text still says something', async () => {
    answer(504, '<html></html>');
    await expect(api('/api/log')).rejects.toMatchObject({ status: 504, message: 'HTTP 504' });
  });
  it('an empty answer stays a success', async () => {
    answer(200, '');
    expect(await api('/api/draft', { method: 'DELETE' })).toEqual({});
  });
});

describe('getState', () => {
  const answer = (status: number, body = '') => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));

  it('in the dev server a missing server means standalone mode (null)', async () => {
    vi.stubEnv('PROD', false);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network'); }));
    expect(await getState()).toBeNull();
    answer(502);
    expect(await getState()).toBeNull();
  });

  it('in the built app a network error or a 5xx answer is an error, not standalone mode', async () => {
    vi.stubEnv('PROD', true);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network'); }));
    await expect(getState()).rejects.toThrow();
    answer(502);
    await expect(getState()).rejects.toThrow();
  });

  it('in the built app a 404 or an HTML page (a proxy that does not pass /api on) is an error too', async () => {
    vi.stubEnv('PROD', true);
    answer(404);
    await expect(getState()).rejects.toThrow();
    answer(200, '<html>sign in</html>');
    await expect(getState()).rejects.toThrow();
  });

  it('a normal answer is returned in both modes', async () => {
    for (const prod of [false, true]) {
      vi.stubEnv('PROD', prod);
      answer(200, JSON.stringify({ version: '1', setupRequired: false, authenticated: false }));
      expect(await getState()).toMatchObject({ authenticated: false });
    }
  });
});

describe('error texts', () => {
  const t = (k: string) => k;
  it('no answer, an answer of the server and a bug are told apart', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    expect(messageOf(await api('/api/draft').catch((e) => e), t)).toBe('auth.err.network');
    expect(messageOf(new ApiError(500, 'io', 'disk full'), t)).toBe('disk full');
    expect(messageOf(new TypeError('x is undefined'), t)).toBe('x is undefined');
  });
});
