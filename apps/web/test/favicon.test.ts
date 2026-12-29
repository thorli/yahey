import { describe, expect, it } from 'vitest';
import { ICON_SOURCES } from '@hpe/core';
import { faviconEntries } from '../src/icon-picker';

const parse = (id: string, json: unknown) => ICON_SOURCES.find((s) => s.id === id)!.parse(json);

describe('icons to choose as favicon', () => {
  it('are written as full addresses, without those that exist only as SVG', () => {
    const entries = [
      ...parse('png', { png: ['sonarr.png'] }),
      ...parse('sh', [{ Reference: 'homepage', PNG: 'Yes' }, { Reference: 'only-svg', PNG: 'No', SVG: 'Yes' }]),
    ];
    expect(faviconEntries(entries, { icons: '', images: '' }).map((e) => e.value)).toEqual([
      'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/png/sonarr.png',
      'https://cdn.jsdelivr.net/gh/selfhst/icons@main/png/homepage.png',
    ]);
  });
});
