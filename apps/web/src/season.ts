// Seasonal logo: on certain days the logo wears a costume (public/logo-<season>.svg, further variants -2, -3).
import { useSyncExternalStore } from 'react';

export type Season = 'newyear' | 'xmas' | 'halloween' | 'april' | 'easter' | 'valentine' | 'carnival' | 'sysadmin' | 'summer' | 'winter';

/** Easter Sunday of a year (Gregorian calendar, Meeus/Jones/Butcher) */
function easter(y: number): Date {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const g = Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3);
  const h = (19 * a + b - Math.floor(b / 4) - g + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}

/** The season of a day in local time. A specific day wins over the summer and winter fillers. */
export function seasonOf(d: Date): Season | null {
  const day = d.getDate(), md = (d.getMonth() + 1) * 100 + day;
  const sinceEaster = Math.round((new Date(d.getFullYear(), d.getMonth(), day).getTime() - easter(d.getFullYear()).getTime()) / 864e5);
  if (md === 1231 || md === 101) return 'newyear';
  if (md >= 1201 && md <= 1226) return 'xmas';
  if (md >= 1024 && md <= 1031) return 'halloween';
  if (md === 401) return 'april';
  if (sinceEaster >= -2 && sinceEaster <= 1) return 'easter'; // Good Friday to Easter Monday
  if (md >= 212 && md <= 214) return 'valentine';
  if (sinceEaster >= -52 && sinceEaster <= -47) return 'carnival'; // Thursday before Ash Wednesday to Shrove Tuesday
  if (md >= 725 && md <= 731 && d.getDay() === 5) return 'sysadmin'; // last Friday in July
  if (md >= 701 && md <= 831) return 'summer';
  if (md >= 1201 || md <= 229) return 'winter'; // meteorological winter
  return null;
}

/** Logo file of a season; `random` (0 to below 1) picks one of its three variants. */
export function logoOf(season: Season, random: number): string {
  const n = Math.floor(random * 3) + 1;
  return `/logo-${season}${n > 1 ? `-${n}` : ''}.svg`;
}

// Drawn once per page load, so that all logos on the page match and none changes while working
const RANDOM = Math.random();

const KEY = 'hpe:season';
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const enabled = (): boolean => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };

export function setSeasonal(on: boolean) {
  try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'off'); } catch { /* without storage the choice is not kept */ }
  subs.forEach((f) => f());
}
export const useSeasonal = (): boolean => useSyncExternalStore(subscribe, enabled);

/** Path of the logo for today. shortcut: the day is read on render, so a tab left open over midnight changes with its next render. */
export function useLogo(): string {
  const season = useSeasonal() ? seasonOf(new Date()) : null;
  return season ? logoOf(season, RANDOM) : '/logo.svg';
}
