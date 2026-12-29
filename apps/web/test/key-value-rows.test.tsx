import { createElement } from 'react';
import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { optionInfo } from '@hpe/core';
import type { Pair } from '@hpe/core';
import { LangCtx } from '../src/context';
import { KeyValueRows } from '../src/forms-ui';

/* The key stands for its text */
const html = (rows: Pair[], props: Partial<ComponentProps<typeof KeyValueRows>> = {}) =>
  renderToStaticMarkup(createElement(LangCtx.Provider, { value: { t: (k) => k, langName: 'x', langs: {} } },
    createElement(KeyValueRows, { of: 'sonarr', spec: (k: string) => optionInfo('sonarr', k), rows, onChange: () => {}, ...props })));
const count = (text: string, part: string) => text.split(part).length - 1;

describe('rows of a widget', () => {
  it('shows a known name as a title, any other in a field', () => {
    expect(count(html([['url', 'http://a']]), 'aria-label="kv.key"')).toBe(0);
    expect(count(html([['ulr', 'http://a'], ['', '']]), 'aria-label="kv.key"')).toBe(2);
    expect(count(html([['url', 'http://a']], { spec: undefined }), 'aria-label="kv.key"')).toBe(1);
  });

  it('has a switch for true and false only, a remark for what homepage may stumble over', () => {
    expect(html([['enableQueue', 'true']])).toMatch(/role="switch" aria-checked="true"/);
    expect(html([['enableQueue', 'false']])).toMatch(/role="switch" aria-checked="false"/);
    for (const value of ['', 'yes', '"false"']) {
      const out = html([['enableQueue', value]]);
      expect([count(out, 'role="switch"'), count(out, 'kv.badSwitch')], value).toEqual([0, 1]);
    }
    const placeholder = html([['enableQueue', '{{HOMEPAGE_VAR_Q}}']]);
    expect([count(placeholder, 'role="switch"'), count(placeholder, 'kv.badSwitch')]).toEqual([0, 0]);
  });

  it('points at a name that is there twice or used outside the rows', () => {
    expect(count(html([['url', 'a'], ['url', 'b']]), 'kv.duplicate')).toBe(1);
    expect(count(html([['type', 'x']], { taken: ['type'] }), 'kv.duplicate')).toBe(1);
    expect(count(html([['', ''], ['', '']]), 'kv.duplicate')).toBe(0);
  });

  it('offers to move a secret in plain text, not a placeholder', () => {
    expect(count(html([['key', 'abc']]), 'secret.move')).toBe(1);
    expect(count(html([['key', '{{HOMEPAGE_VAR_K}}']]), 'secret.move')).toBe(0);
  });
});
