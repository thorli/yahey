import { describe, expect, it } from 'vitest';
import { builtInInfoWidgets, infoOptions, optionInfo } from '../src/catalog';
// @ts-expect-error plain JavaScript without types
import { resultOptions, sourceOptions } from '../../../scripts/catalog/build.mjs';
// @ts-expect-error plain JavaScript without types
import { mdnValues } from '../../../scripts/catalog/refs.mjs';

describe('internal catalogue tool: values of options', () => {
  it('finds names, values and defaults in the source of a widget', () => {
    const s = sourceOptions([`const sizes = {
  "4xl": "text-4xl",
  lg: "text-lg",
};
const { text_size: textSize, view = "summary" } = options;
sizes[textSize || "lg"]; if (view === "details" || widget?.range !== "day") {} other === "x";`]);
    expect([...s.reads].sort()).toEqual(['range', 'text_size', 'view']);
    expect(s.values).toEqual({ text_size: ['4xl', 'lg'], view: ['details'], range: ['day'] });
    expect(s.defaults).toEqual({ view: 'summary', text_size: 'lg' });
  });

  it('reads both shapes of an MDN definition list', () => {
    const md = '- `hour`\n  - : Possible values are `"numeric"` and `"2-digit"`.\n- `loading`\n  - : When:\n    - `eager`\n      - : now `"x"`\n    - `lazy`\n      - : later\n';
    expect([mdnValues(md, 'hour'), mdnValues(md, 'loading'), mdnValues(md, 'gone')]).toEqual([['numeric', '2-digit'], ['eager', 'lazy'], []]);
  });

  it('lays corrections over the proposal', () => {
    const opts = { a: { p: { k: 'switch', e: 'true' } }, b: { p: { k: 'list', v: ['x', 'y'], e: 'x' } } };
    expect(resultOptions([['b', 'x']], opts, { a: { o: null }, c: { o: { k: 'multi' } } })).toEqual({ b: { k: 'list', v: ['x', 'y'] }, c: { k: 'multi' } });
    expect(resultOptions([['b', 'x']], opts, { a: { o: null }, b: { o: { k: 'text' } } })).toBeUndefined();
  });
});

describe('catalogue after reading all docs pages by hand', () => {
  it('keeps what the parser alone does not find', () => {
    expect(optionInfo('coinmarketcap', 'defaultinterval')).toMatchObject({ k: 'list', v: ['1h', '24h', '7d', '30d'] });
    expect(optionInfo('ntfy', 'key')?.k).toBe('text');
    /* homepage reads units, the docs say unit */
    expect([optionInfo('glances', 'units', true)?.k, optionInfo('glances', 'unit', true)]).toEqual(['list', undefined]);
    /* labels built at runtime: only the docs know them */
    expect(optionInfo('unraid', 'fields')?.v).toContain('pool1UsedSpace');
  });

  it('fills in mappings for the info widget Custom API, which shows nothing without them', () => {
    expect(builtInInfoWidgets().find((w) => w.type === 'customapi')!.fields.map(([k]) => k)).toContain('mappings');
  });

  it('offers a link for every info widget but the search', () => {
    const of = (type: string) => infoOptions(builtInInfoWidgets().find((w) => w.type === type)!);
    expect(of('logo')).toEqual(['icon', 'href', 'target']);
    expect(of('search')).not.toContain('href');
    expect(optionInfo('logo', 'target', true)?.v).toContain('_self');
  });
});
