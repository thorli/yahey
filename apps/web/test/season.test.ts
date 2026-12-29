import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { logoOf, seasonOf } from '../src/season';

const on = (y: number, m: number, d: number) => seasonOf(new Date(y, m - 1, d, 12));

describe('seasonal logo', () => {
  it('fixed days', () => {
    expect(on(2026, 12, 1)).toBe('xmas');
    expect(on(2026, 12, 26)).toBe('xmas');
    expect(on(2026, 12, 27)).toBe('winter');
    expect(on(2026, 12, 30)).toBe('winter');
    expect(on(2026, 11, 30)).toBeNull();
    expect(on(2026, 12, 31)).toBe('newyear');
    expect(on(2027, 1, 1)).toBe('newyear');
    expect(on(2027, 2, 14)).toBe('valentine');
    expect(on(2027, 4, 1)).toBe('april');
    expect(on(2027, 10, 24)).toBe('halloween');
    expect(on(2027, 10, 31)).toBe('halloween');
    expect(on(2027, 11, 1)).toBeNull();
    expect(on(2027, 5, 10)).toBeNull();
  });
  it('days that depend on Easter (2027: 28 March, 2025: 20 April)', () => {
    expect(on(2027, 2, 3)).toBe('winter');
    expect(on(2027, 2, 4)).toBe('carnival');
    expect(on(2027, 2, 9)).toBe('carnival');
    expect(on(2027, 2, 10)).toBe('winter');
    expect(on(2027, 3, 25)).toBeNull();
    expect(on(2027, 3, 26)).toBe('easter');
    expect(on(2027, 3, 29)).toBe('easter');
    expect(on(2027, 3, 30)).toBeNull();
    expect(on(2025, 4, 20)).toBe('easter');
  });
  it('a specific day wins over summer and winter', () => {
    expect(on(2027, 1, 2)).toBe('winter');
    expect(on(2024, 2, 29)).toBe('winter');
    expect(on(2028, 2, 29)).toBe('carnival'); // Shrove Tuesday 2028
    expect(on(2027, 7, 29)).toBe('summer');
    expect(on(2027, 7, 30)).toBe('sysadmin');
    expect(on(2027, 7, 23)).toBe('summer');
    expect(on(2027, 8, 31)).toBe('summer');
    expect(on(2027, 9, 1)).toBeNull();
  });
  it('the random number picks one of the variants', () => {
    expect([0, 0.34, 0.99].map((r) => logoOf('newyear', r))).toEqual(['/logo-newyear.svg', '/logo-newyear-2.svg', '/logo-newyear-3.svg']);
  });
  it('every season has its logo files', () => {
    const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public');
    const seasons = new Set<string>();
    for (let d = new Date(2027, 0, 1, 12); d.getFullYear() === 2027; d.setDate(d.getDate() + 1)) { const s = seasonOf(d); if (s) seasons.add(s); }
    expect(seasons.size).toBe(10);
    for (const s of seasons) for (const r of [0, 0.34, 0.99]) expect(fs.existsSync(path.join(dir, logoOf(s, r))), logoOf(s, r)).toBe(true);
  });
});
