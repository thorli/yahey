// Developer mode: enabled by the server (HPE_DEBUG=1, start with -DebugMode) and toggled in the browser with Alt+Shift+D
// Only then do debug displays appear (raw generator output, split view, technical hints).
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export const DEBUG_KEY = 'hpe:debug';

export const readStoredDebug = (): boolean => {
  try { return localStorage.getItem(DEBUG_KEY) === '1'; } catch { return false; }
};
export const writeStoredDebug = (on: boolean) => {
  try { if (on) localStorage.setItem(DEBUG_KEY, '1'); else localStorage.removeItem(DEBUG_KEY); } catch { /* without storage the choice only applies to this session */ }
};

type KeyInfo = Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'key' | 'code'>;
/**
 * Alt+Shift+D (Ctrl+Shift+D belongs to bookmarks in browsers). The D key is recognized by its position
 * (code), not by the character: with Alt other characters are produced on a Mac. Ctrl and Cmd must not be pressed,
 * so that AltGr input (Ctrl+Alt on Windows) and browser shortcuts do not trigger it.
 */
export const isDebugShortcut = (e: KeyInfo): boolean =>
  e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyD';

/** Short id of a text (FNV-1a, 8 hex digits) for the technical hints */
export function shortHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

interface DebugCtx { available: boolean; on: boolean; toggle: () => void }
const Ctx = createContext<DebugCtx>({ available: false, on: false, toggle: () => {} });
export const useDebug = () => useContext(Ctx);

export function DebugProvider({ available, children }: { available: boolean; children: React.ReactNode }) {
  const [stored, setStored] = useState(readStoredDebug);
  const toggle = useCallback(() => setStored((s) => { writeStoredDebug(!s); return !s; }), []);

  useEffect(() => {
    if (!available) return;
    const onKey = (e: KeyboardEvent) => { if (isDebugShortcut(e)) { e.preventDefault(); toggle(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [available, toggle]);

  const value = useMemo(() => ({ available, on: available && stored, toggle }), [available, stored, toggle]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
