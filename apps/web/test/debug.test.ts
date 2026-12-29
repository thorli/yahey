import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEBUG_KEY, isDebugShortcut, readStoredDebug, shortHash, writeStoredDebug } from '../src/debug';

const key = (o: Partial<Parameters<typeof isDebugShortcut>[0]>) =>
  ({ ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, key: '', code: '', ...o });

describe('keyboard shortcut Alt+Shift+D', () => {
  it('Alt+Shift+D triggers', () => {
    expect(isDebugShortcut(key({ altKey: true, shiftKey: true, key: 'D', code: 'KeyD' }))).toBe(true);
  });
  it('applies regardless of the produced character (Mac: Option+Shift+D yields a different character)', () => {
    expect(isDebugShortcut(key({ altKey: true, shiftKey: true, key: 'Î', code: 'KeyD' }))).toBe(true);
  });
  it('the bookmark shortcut Ctrl+Shift+D (also Cmd+Shift+D) does not trigger', () => {
    expect(isDebugShortcut(key({ ctrlKey: true, shiftKey: true, key: 'D', code: 'KeyD' }))).toBe(false);
    expect(isDebugShortcut(key({ metaKey: true, shiftKey: true, key: 'D', code: 'KeyD' }))).toBe(false);
  });
  it('AltGr (Ctrl+Alt on Windows) does not trigger', () => {
    expect(isDebugShortcut(key({ altKey: true, ctrlKey: true, shiftKey: true, code: 'KeyD' }))).toBe(false);
  });
  it('not without Alt, without Shift or with another key', () => {
    expect(isDebugShortcut(key({ shiftKey: true, key: 'D', code: 'KeyD' }))).toBe(false);
    expect(isDebugShortcut(key({ altKey: true, key: 'd', code: 'KeyD' }))).toBe(false);
    expect(isDebugShortcut(key({ altKey: true, shiftKey: true, key: 'E', code: 'KeyE' }))).toBe(false);
  });
});

describe('stored choice', () => {
  const fake = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } };
  };
  afterEach(() => vi.unstubAllGlobals());

  it('default is off, on and off are stored', () => {
    vi.stubGlobal('localStorage', fake());
    expect(readStoredDebug()).toBe(false);
    writeStoredDebug(true);
    expect(localStorage.getItem(DEBUG_KEY)).toBe('1');
    expect(readStoredDebug()).toBe(true);
    writeStoredDebug(false);
    expect(localStorage.getItem(DEBUG_KEY)).toBeNull();
    expect(readStoredDebug()).toBe(false);
  });
  it('without storage (blocked or missing) it stays off and does not throw', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('gesperrt'); }, setItem: () => { throw new Error('gesperrt'); }, removeItem: () => { throw new Error('gesperrt'); } });
    expect(readStoredDebug()).toBe(false);
    expect(() => writeStoredDebug(true)).not.toThrow();
  });
});

describe('shortHash', () => {
  it('returns eight hex digits, same text same id, different text different id', () => {
    expect(shortHash('abc')).toMatch(/^[0-9a-f]{8}$/);
    expect(shortHash('abc')).toBe(shortHash('abc'));
    expect(shortHash('abc')).not.toBe(shortHash('abd'));
    expect(shortHash('')).toBe('811c9dc5');
  });
});
