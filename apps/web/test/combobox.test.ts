import { describe, expect, it } from 'vitest';
import { comboMatches } from '../src/forms-ui';

const options = [
  { value: 'pihole', label: 'Pi-hole', detail: 'pihole' },
  { value: 'sonarr', label: 'Sonarr', detail: 'sonarr' },
  { value: 'prowlarr', label: 'Prowlarr', detail: 'prowlarr' },
  { value: 'uptime-kuma', label: 'Uptime Kuma', detail: 'uptimekuma' },
];
const values = (q: string) => comboMatches(options, q).map((o) => o.value);

describe('comboMatches', () => {
  it('returns everything for an empty query', () => { expect(values('  ')).toEqual(options.map((o) => o.value)); });
  it('ignores case, spaces and punctuation and also searches value and detail', () => {
    expect(values('PI HOLE')).toEqual(['pihole']);
    expect(values('uptimek')).toEqual(['uptime-kuma']);
  });
  it('puts labels that start with the query first', () => { expect(values('arr')).toEqual(['sonarr', 'prowlarr']); expect(values('p')).toEqual(['pihole', 'prowlarr', 'uptime-kuma']); });
  it('finds nothing for an unknown name', () => { expect(values('zzz')).toEqual([]); });
});
