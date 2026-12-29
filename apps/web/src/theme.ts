import { useSyncExternalStore } from 'react';

/** Appearance of the editor (theme and size). The dashboard preview has its own theme. */
export type ThemeMode = 'system' | 'light' | 'dark';
export type ScaleMode = 'small' | 'normal' | 'large';
/** Farbton des hellen Themes: stone (Standard), paper (Papier), sage (Salbei) */
export type ToneMode = 'stone' | 'paper' | 'sage';
const TONES = ['stone', 'paper', 'sage'] as const;

const THEME_KEY = 'hpe:theme';
const TONE_KEY = 'hpe:tone';
const SCALE_KEY = 'hpe:scale';

const read = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
  try {
    const v = localStorage.getItem(key);
    return allowed.includes(v as T) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch { /* the UI works without storage as well */ }
};

const systemTheme = (): 'light' | 'dark' =>
  typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';

const resolveTheme = (mode: ThemeMode): 'light' | 'dark' => (mode === 'system' ? systemTheme() : mode);

function applyTheme(mode: ThemeMode) {
  document.documentElement.dataset.theme = resolveTheme(mode);
}
function applyTone(mode: ToneMode) {
  if (mode === 'stone') delete document.documentElement.dataset.tone;
  else document.documentElement.dataset.tone = mode;
}
function applyScale(mode: ScaleMode) {
  if (mode === 'normal') delete document.documentElement.dataset.scale;
  else document.documentElement.dataset.scale = mode;
}

/* One state for the menu, the command palette and the listener below */
let current = {
  theme: read<ThemeMode>(THEME_KEY, ['system', 'light', 'dark'], 'system'),
  tone: read<ToneMode>(TONE_KEY, TONES, 'stone'),
  scale: read<ScaleMode>(SCALE_KEY, ['small', 'normal', 'large'], 'normal'),
};
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const choose = (change: Partial<typeof current>) => { current = { ...current, ...change }; subs.forEach((f) => f()); };

export const setTheme = (theme: ThemeMode) => { write(THEME_KEY, theme); applyTheme(theme); choose({ theme }); };
export const setTone = (tone: ToneMode) => { write(TONE_KEY, tone); applyTone(tone); choose({ tone }); };
export const setScale = (scale: ScaleMode) => { write(SCALE_KEY, scale); applyScale(scale); choose({ scale }); };
export const useAppearance = () => useSyncExternalStore(subscribe, () => current);

/** Call once before the first render so that nothing flashes. */
export function initAppearance() {
  applyTheme(current.theme); applyTone(current.tone); applyScale(current.scale);
  // With "System" follow the operating system, even while the editor is open
  if (typeof matchMedia === 'function') matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => applyTheme(current.theme));
}
