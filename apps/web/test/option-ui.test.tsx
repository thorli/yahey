import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { newOption, optionInfo } from '@hpe/core';
import type { Pair } from '@hpe/core';
import { LangCtx } from '../src/context';
import { KeyValueRows } from '../src/forms-ui';
import { ListField, clockMisplaced, clockSample, clockValueSample, withOption } from '../src/option-ui';
import { Select } from '../src/ui';

/* The key stands for its text */
const html = (type: string, row: Pair, info = false) =>
  renderToStaticMarkup(createElement(LangCtx.Provider, { value: { t: (k) => k, langName: 'x', langs: {} } },
    createElement(KeyValueRows, { of: type, spec: (k: string) => optionInfo(type, k, info), rows: [row], onChange: () => {} })));
const chosen = (out: string) => out.match(/<option value="([^"]*)" selected/)?.[1];

describe('field of an option whose values are known', () => {
  it('a list offers its plain values, names the default below and takes an own value', () => {
    const out = html('tracearr', ['view', 'summary']);
    expect(out).toContain('>details</option>');
    expect(out.match(/opt\.defaultIs/g)).toHaveLength(1);
    expect(html('calendar', ['view', 'monthly'])).not.toContain('opt.defaultIs'); // the docs name none
    expect(out).toContain('opt.own');
    expect([chosen(out), out.includes('opt.unknown')]).toEqual(['summary', false]);
  });

  it('a value the docs do not name stays chosen, with a remark; a placeholder without one', () => {
    const odd = html('calendar', ['view', 'weekly']);
    expect([chosen(odd), odd.includes('opt.unknown')]).toEqual(['weekly', true]);
    const placeholder = html('calendar', ['view', '{{HOMEPAGE_VAR_V}}']);
    expect([chosen(placeholder), placeholder.includes('opt.unknown')]).toEqual(['{{HOMEPAGE_VAR_V}}', false]);
  });

  it('no value shows as the plain default, or as a choice of its own if there is none', () => {
    const options = (value: string, def?: string) => [...renderToStaticMarkup(createElement(LangCtx.Provider, { value: { t: (k) => k, langName: 'x', langs: {} } },
      createElement(ListField, { value, onChange: () => {}, values: ['long', 'short'], def, empty: true }))).matchAll(/<option([^>]*)>([^<]*)/g)].map((m) => (m[1].includes('selected') ? '>' : '') + m[2]);
    expect(options('', 'long')).toEqual(['>long', 'short', 'opt.own']);
    expect(options('short', 'long')).toEqual(['long', '>short', 'opt.own']);
    expect(options('')).toEqual(['>opt.empty', 'long', 'short', 'opt.own']);
  });

  it('suggestions leave the text free', () => {
    const out = html('glances', ['metric', 'network:eth0']);
    expect(out).toContain('value="network:eth0"');
    expect(out).toContain('opt.suggestions');
  });

  it('several values are single chips, anything but a list stays text', () => {
    const out = html('search', ['provider', '[google, my]'], true);
    expect(out.match(/aria-pressed="true"[^>]*>(\w+)/g)?.map((x) => x.split('>')[1])).toEqual(['google']);
    expect(out).toContain('opt.remove');
    expect(html('coinmarketcap', ['symbols', '{{HOMEPAGE_VAR_S}}'])).toContain('value="{{HOMEPAGE_VAR_S}}"');
    expect(html('coinmarketcap', ['symbols', '[]'])).toContain('opt.noneChosen');
  });

  it('a new option starts with a value homepage accepts', () => {
    expect([newOption('calendar', 'view'), newOption('truenas', 'nasType'), newOption('search', 'target', true), newOption('glances', 'metric')])
      .toEqual([['view', 'monthly'], ['nasType', 'scale'], ['target', '_blank'], ['metric', '']]);
  });
});

describe('Select', () => {
  it('shows a value that is not in its list instead of another one', () => {
    const out = (value: string) => renderToStaticMarkup(createElement(Select, { value, onChange: () => {} }, createElement('option', { value: '' }, 'none'), ['a', 'b'].map((x) => createElement('option', { key: x }, x))));
    expect(chosen(out('zz'))).toBe('zz');
    expect(out('b').match(/<option/g)).toHaveLength(3);
  });
});

describe('sample of the clock', () => {
  it('follows the locale and survives options that do not go together', () => {
    expect(clockSample([['format.year', 'numeric'], ['format.month', 'long']], 'de')).toMatch(/^\p{L}+ \d{4}$/u);
    expect(clockSample([['locale', 'en'], ['format.weekday', 'long']], 'de')).toMatch(/day$/);
    expect(clockSample([['format.dateStyle', 'long'], ['format.month', 'long']], 'de')).toBeNull();
    for (const row of [['format.timeZone', ''], ['format.timeZone', 'Europe/Nowhere'], ['format.month', 'weird'], ['locale', '']] as Array<[string, string]>) expect(clockSample([row], 'de'), row.join()).toBeNull();
    expect(clockSample([['format.timeStyle', '{{HOMEPAGE_VAR_T}}'], ['locale', '{{HOMEPAGE_VAR_L}}']], '')).toBeTruthy();
  });
});

describe('sample of one value of the clock', () => {
  const samples = (key: string, values: string[], rows: Pair[], lang: string) => new Set(values.map((v) => clockValueSample(rows, key, v, lang))).size;
  it('tells the values apart, whatever else is set', () => {
    for (const lang of ['de', 'en']) {
      expect(samples('format.hourCycle', ['h11', 'h12', 'h23', 'h24'], [['format.dateStyle', 'long'], ['format.hour12', 'true'], ['format.hourCycle', 'h23']], lang), lang).toBe(4);
      expect(samples('format.day', ['numeric', '2-digit'], [], lang), lang).toBe(2);
    }
  });
  it('follows the hour cycle that is set', () => {
    expect(clockValueSample([['format.hourCycle', 'h23']], 'format.timeStyle', 'short', 'en')).toBe('09:07');
  });
});

describe('options of the clock that have no effect', () => {
  it('names the right place, and leaves options alone that Intl knows but the docs do not', () => {
    expect(['format.locale', 'hourCycle', 'format.foo'].map(clockMisplaced)).toEqual(['locale', 'format.hourCycle', '']);
    expect(['locale', 'format.timeStyle', 'format.dayPeriod', 'text_size', 'href', 'format.', ''].map(clockMisplaced).filter((x) => x !== undefined)).toEqual([]);
  });
});

describe('text size', () => {
  it('is a slider, any value that is no step of it stays as it is', () => {
    const out = html('greeting', ['text_size', '2xl'], true);
    expect(out).toContain('type="range"');
    expect(out).toContain('aria-valuetext="2xl · 24 px"');
    expect(chosen(html('datetime', ['text_size', '{{HOMEPAGE_VAR_S}}'], true))).toBe('{{HOMEPAGE_VAR_S}}');
  });
});

describe('an option with a field of its own', () => {
  it('changes in its place, starts at the top and goes when it is empty', () => {
    const rows: Pair[] = [['href', '/'], ['icon', 'a']];
    expect(withOption(rows, 'icon', 'b')).toEqual([['href', '/'], ['icon', 'b']]);
    expect(withOption([['href', '/']], 'icon', 'b')).toEqual([['icon', 'b'], ['href', '/']]);
    expect(withOption(rows, 'icon', '')).toEqual([['href', '/']]);
  });
});
