import { afterEach, expect, it, vi } from 'vitest';
import { messageOf } from '../src/api';
import { fetchDocs } from '../src/catalog-ui';

afterEach(() => vi.unstubAllGlobals());

const NDJSON = { 'content-type': 'application/x-ndjson; charset=utf-8' };
const shown = async (body: BodyInit, headers: HeadersInit = NDJSON) => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { headers })));
  return fetchDocs(() => {}, new AbortController().signal).then((r) => r, (e) => messageOf(e, (k) => k));
};

it('reading the docs always ends with the result or a reason to show', async () => {
  expect(await shown('{"done":1,"total":2,"name":"a"}\n{"result":{"ok":1}}\n')).toEqual({ ok: 1 });
  expect(await shown('{"done":1,"total":2,"name":"a"}\n')).toBe('auth.err.network'); // server stopped half-way
  expect(await shown(new ReadableStream({ start: (c) => c.error(new TypeError('network error')) }))).toBe('auth.err.network');
  expect(await shown('<html>sign in</html>', { 'content-type': 'text/html' })).toMatch(/^Not an answer of the YAHEY! server/);
});
