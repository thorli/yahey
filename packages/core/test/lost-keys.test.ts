import { describe, expect, it } from 'vitest';
import { lostKeys, newMapping, newWidget, widgetPairs } from '../src/model';

describe('lostKeys', () => {
  it('names replaced and removed entries', () => {
    expect(lostKeys([['url', 'http://nas'], ['key', 'secret']], [['url', 'http://example']])).toEqual(['url', 'key']);
  });
  it('ignores kept values, empty rows and untouched placeholders', () => {
    expect(lostKeys([['url', 'http://nas'], ['', 'x'], ['user', ' '], ['key', 'apikey']], [['url', 'http://nas']], [['key', 'apikey']])).toEqual([]);
  });
});

describe('widgetPairs', () => {
  it('lists fields, headers and each nested block, so lostKeys can name them', () => {
    const w = { ...newWidget(), type: 'customapi', fields: [['url', 'http://nas']] as [string, string][], headers: [['X-Token', 's']] as [string, string][],
      requestBody: 'q: 1', mappings: [{ ...newMapping(), field: 'a', label: 'A' }], block: 'extra:\n  x: 1' };
    expect(lostKeys(widgetPairs(w), widgetPairs(newWidget()))).toEqual(['url', 'headers', 'requestBody', 'mappings', 'extra']);
    expect(lostKeys(widgetPairs(w), widgetPairs({ ...w, requestBody: 'q: 2' }))).toEqual(['requestBody']);
  });
});
