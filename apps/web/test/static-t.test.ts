import { afterEach, expect, it, vi } from 'vitest';
import { applyLang, currentLang } from '../src/static-t';

afterEach(() => vi.unstubAllGlobals());

it('the language is the one chosen, otherwise that of the browser', () => {
  const root = { lang: 'de' }; let saved: string | null = null;
  vi.stubGlobal('document', { documentElement: root });
  vi.stubGlobal('localStorage', { getItem: () => saved });
  vi.stubGlobal('navigator', { language: 'en-GB' });
  applyLang();
  expect([currentLang(), root.lang]).toEqual(['english', 'en']);
  vi.stubGlobal('navigator', { language: 'de-AT' });
  expect(currentLang()).toBe('german');
  saved = '{"current":"english"}';
  expect(currentLang()).toBe('english');
});
