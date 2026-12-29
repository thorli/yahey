import { describe, expect, it } from 'vitest';
import { WIDGET_CATALOG, INFO_WIDGETS, CATALOG_BY_TYPE, fieldMismatch } from '../src/catalog';

describe('widget catalog', () => {
  it('types are unique and every entry has page, type, name and fields', () => {
    const types = WIDGET_CATALOG.map((w) => w.t);
    expect(new Set(types).size).toBe(types.length);
    for (const w of WIDGET_CATALOG) {
      expect(w.s, w.t).toBeTruthy();
      expect(w.n, w.t).toBeTruthy();
      expect(Array.isArray(w.f), w.t).toBe(true);
      for (const [k, v] of w.f) { expect(typeof k).toBe('string'); expect(typeof v).toBe('string'); }
      if (w.a) expect(w.a.every((x: unknown) => typeof x === 'string' && x), w.t).toBe(true);
    }
  });

  it('aliases point to an existing docs page of the target', () => {
    for (const w of WIDGET_CATALOG.filter((x) => x.d)) expect(WIDGET_CATALOG.some((o) => o.s === w.d), `${w.t} -> ${w.d}`).toBe(true);
  });

  it('CATALOG_BY_TYPE finds every type', () => {
    for (const w of WIDGET_CATALOG) expect((CATALOG_BY_TYPE as Record<string, unknown>)[w.t]).toBeTruthy();
  });

  it('info widgets are unique and have a docs page and options as pairs', () => {
    const types = INFO_WIDGETS.map((w) => w.type);
    expect(new Set(types).size).toBe(types.length);
    for (const w of INFO_WIDGETS) {
      expect(w.label, w.type).toBeTruthy();
      expect(w.doc, w.type).toBeTruthy();
      for (const p of w.fields) expect(p).toHaveLength(2);
    }
  });
});

describe('fieldMismatch', () => {
  it('names keys the docs do not list for the type and listed keys that are missing', () => {
    expect(fieldMismatch('proxmox', ['url', 'key', 'refreshInterval', ' ', ''])).toEqual({ extra: ['key'], missing: ['username', 'password', 'node'] });
    expect(fieldMismatch('sonarr', ['url', 'key', 'fields', 'hideErrors'])).toEqual({ extra: [], missing: ['enableQueue'] });
  });
  it('has nothing to compare for an unknown or empty type', () => {
    expect(fieldMismatch('my-own-widget', ['foo'])).toEqual({ extra: [], missing: [] });
    expect(fieldMismatch('', ['url'])).toEqual({ extra: [], missing: [] });
  });
});
