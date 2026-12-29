import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { applyImportBatch, emptyConfig } from '@hpe/core';
import { CheckPane, WarnCount } from '../src/check-ui';
import { EditorCtx, LangCtx } from '../src/context';
import type { EditorCtxValue, TFunc } from '../src/context';

const t: TFunc = (key, vars) => (vars && 'count' in vars ? `${key}:${vars.count}` : key);
const show = (part: typeof CheckPane | typeof WarnCount, services: string) => {
  const { cfg } = applyImportBatch(emptyConfig(), [{ name: 'services.yaml', text: services }], t);
  return renderToStaticMarkup(createElement(LangCtx.Provider, { value: { t, langName: 'english', langs: {} } },
    createElement(EditorCtx.Provider, { value: { cfg, nav: 'dash' } as unknown as EditorCtxValue }, createElement(part))));
};

describe('check', () => {
  it('the number on the tab counts what is probably wrong, not hints', () => {
    expect(show(WarnCount, '- A:\n    - S:\n        href: http://s\n    - S:\n        href: http://t\n')).toContain('check.count:1');
    expect(show(WarnCount, '- A:\n    - S:\n        description: x\n')).toBe('');
  });
  it('several keys in plain text are one line that opens, a single one is a normal finding', () => {
    const service = (name: string) => `    - ${name}:\n        href: http://s\n        widget:\n            type: sonarr\n            url: http://s\n            key: abc123def456\n`;
    const one = show(CheckPane, `- A:\n${service('S')}`), two = show(CheckPane, `- A:\n${service('S')}${service('T')}`);
    expect([one.includes('<details'), one.includes('check.plain-secret')]).toEqual([false, true]);
    expect([two.includes('check.secrets:2'), two.includes('check.plain-secret'), two.match(/<button/g)?.length]).toEqual([true, false, 2]);
  });
});
