import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { emptyConfig } from '@hpe/core';
import type { Background } from '@hpe/core';
import { EditorCtx, LangCtx } from '../src/context';
import { FrostBlocked } from '../src/look-ui';

const html = (background: Partial<Background>) => {
  const cfg = emptyConfig();
  Object.assign(cfg.background, background);
  return renderToStaticMarkup(createElement(LangCtx.Provider, { value: { t: (k, v) => k + Object.values(v ?? {}).join(), langName: 'x', langs: {} } },
    createElement(EditorCtx.Provider, { value: { setCfg: () => {} } as never }, createElement(FrostBlocked, { cfg }))));
};

describe('frosted cards against the filters of the background', () => {
  it('says nothing while no filter works in homepage', () => {
    expect(html({ image: '/images/a.jpg', opacity: '15' })).toBe('');
    expect(html({ brightness: '63', blur: 'none' })).toBe(''); // homepage has no class for 63
  });

  it('names only the filters that are set, and offers the rule for the image', () => {
    const out = html({ image: '/images/a.jpg', brightness: '50' });
    expect(out).toContain('look.frost.blockedlook.brightness 50 %<');
    expect(out).not.toContain('look.saturate');
    expect(out).toContain('#background { filter: brightness(50%); }');
  });

  it('without an image there is only the reset', () => {
    const out = html({ brightness: '50' });
    expect([out.includes('look.frost.reset'), out.includes('look.frost.insert')]).toEqual([true, false]);
  });
});
