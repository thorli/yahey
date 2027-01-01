import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { emptyConfig } from '@hpe/core';
import type { Kubernetes } from '@hpe/core';
import { LangCtx } from '../src/context';
import { GlobalPanel } from '../src/forms';

describe('kubernetes form', () => {
  const chosen = (kubernetes: Partial<Kubernetes> = {}) => {
    const c = emptyConfig(), cfg = { ...c, kubernetes: { ...c.kubernetes, ...kubernetes } };
    const out = renderToStaticMarkup(createElement(LangCtx.Provider, { value: { t: (k) => k, langName: 'x', langs: {} } },
      createElement(GlobalPanel, { cfg, setCfg: () => {}, setSettings: () => {}, category: 'kubernetes' })));
    return [...out.matchAll(/<option[^>]* selected=""[^>]*>([^<]*)/g)].map((m) => m[1]);
  };
  it('shows what homepage does without a value: no connection, of the sources only ingress', () => {
    expect(chosen()).toEqual(['disabled', 'true', 'false', 'false']);
  });
  it('shows the values of the file, a placeholder as it is', () => {
    expect(chosen({ mode: 'cluster', ingress: false, traefik: '{{HOMEPAGE_VAR_T}}', gateway: true })).toEqual(['cluster', 'false', '{{HOMEPAGE_VAR_T}}', 'true']);
  });
});
