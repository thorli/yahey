import { load as yaml } from 'js-yaml';
import { describe, expect, it } from 'vitest';
import { applyImportFile, buildAll, emptyConfig, listItem, listItems, listText } from '../src';
import type { Service } from '../src';
import { t } from './helpers';

const file = (type: string, line: string) => `- G:\n    - S:\n        widget:\n          type: ${type}\n          ${line}\n`;
const load = (type: string, line: string) => applyImportFile(emptyConfig(), 'services.yaml', file(type, line), t).cfg;
const widget = (c: ReturnType<typeof load>) => (c.groups[0].items[0] as Service).widgets[0];
const read = (c: ReturnType<typeof load>) => (yaml(buildAll(c)['services.yaml']) as any)[0].G[0].S.widget;

describe('options with several values', () => {
  it('stay an option when the file is read, and mean the same when it is written', () => {
    for (const [type, line, key, value] of [
      ['coinmarketcap', 'symbols: [BTC, "1", "true", "a, b"]', 'symbols', ['BTC', '1', 'true', 'a, b']],
      ['coinmarketcap', 'symbols:\n            - BTC\n            - LTC', 'symbols', ['BTC', 'LTC']],
      ['spoolman', 'spoolIds: [1, 2]', 'spoolIds', [1, 2]],
      ['coinmarketcap', 'symbols: BTC', 'symbols', 'BTC'],
      ['coinmarketcap', 'symbols: "{{HOMEPAGE_VAR_S}}"', 'symbols', '{{HOMEPAGE_VAR_S}}'],
    ] as const) {
      const c = load(type, line);
      expect([widget(c).fields.map(([k]) => k), widget(c).block], line).toEqual([[key], '']);
      expect(read(c)[key], line).toEqual(value);
    }
  });

  it('lists of anything else stay a block', () => {
    expect(widget(load('sonarr', 'rows:\n            - field: a')).block).toContain('rows');
  });

  it('takes a list apart and puts it together again', () => {
    expect(listItems('[BTC, "a, b", \'it\'\'s\']')!.map((x) => x.text)).toEqual(['BTC', 'a, b', "it's"]);
    expect(listItems('google')).toEqual([{ raw: 'google', text: 'google' }]);
    expect(listItems('')).toEqual([]);
    for (const odd of ['{{HOMEPAGE_VAR_X}}', '[a, [b]]', '[{ a: 1 }]', '[a, "b]']) expect(listItems(odd), odd).toBeNull();
    for (const same of ['[BTC, "1"]', '[1, 2]', '[one]', 'google']) expect(listText(listItems(same)!, 'x', same)).toBe(same);
    expect([listText([{ raw: 'one', text: 'one' }], 'slugs', ''), listText([], 'slugs', '[one]')]).toEqual(['[one]', '']);
    expect(listText(listItems('a, b')!, 'fields', 'a, b')).toBe('a, b');
    expect(listText([...listItems('google')!, { raw: listItem('bing'), text: 'bing' }], 'provider', 'google')).toBe('[google, bing]');
    expect(yaml(listText([...listItems('C:')!, { raw: listItem('D:'), text: 'D:' }], 'disk', 'C:'))).toEqual(['C:', 'D:']);
    expect(listText(listItems('C:')!, 'disk', 'C:')).toBe('C:');
    expect(['a, b', 'x]', '#1', 'a: b'].map((x) => yaml(`[${listItem(x)}]`))).toEqual([['a, b'], ['x]'], ['#1'], ['a: b']]);
  });
});
