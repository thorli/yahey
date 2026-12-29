import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let light = false; let changed: Array<() => void>; let root: { dataset: Record<string, string> };
beforeEach(() => {
  light = false; changed = []; root = { dataset: {} };
  vi.resetModules(); // the choice is read once, when the module loads
  vi.stubGlobal('document', { documentElement: root });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.stubGlobal('matchMedia', () => ({ get matches() { return light; }, addEventListener: (_: string, f: () => void) => { changed.push(f); } }));
});
afterEach(() => vi.unstubAllGlobals());
const systemTurns = (to: 'light' | 'dark') => { light = to === 'light'; changed.forEach((f) => f()); };

it('follows the system until a theme is chosen, and again after choosing "System"', async () => {
  const { initAppearance, setTheme } = await import('../src/theme');
  initAppearance();
  expect(root.dataset.theme).toBe('dark');
  systemTurns('light');
  expect(root.dataset.theme).toBe('light');
  setTheme('dark');
  systemTurns('dark'); systemTurns('light');
  expect(root.dataset.theme).toBe('dark');
  setTheme('system');
  expect(root.dataset.theme).toBe('light');
  systemTurns('dark');
  expect(root.dataset.theme).toBe('dark');
});
