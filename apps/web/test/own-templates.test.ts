import { describe, expect, it } from 'vitest';
import { applyLook, emptyConfig, lookOf } from '@hpe/core';
import { imageName, isSaved } from '../src/own-templates';

describe('own templates', () => {
  const cfg = { ...emptyConfig(), customCss: '.a {}\n' };
  const list = [{ id: '1', name: 'A', look: JSON.parse(JSON.stringify(lookOf(cfg, true))) }];

  it('knows whether the present look is saved', () => {
    expect(isSaved(cfg, list)).toBe(true);
    expect(isSaved(applyLook({ ...cfg, customCss: '' }, list[0].look), list)).toBe(true);
    expect(isSaved({ ...cfg, customCss: '.b {}\n' }, list)).toBe(false);
    expect(isSaved({ ...cfg, background: { ...cfg.background, opacity: '50' } }, list)).toBe(false);
    expect(isSaved(cfg, [{ ...list[0], look: lookOf(cfg, false) }])).toBe(false); // the CSS would be lost
  });

  it.each([['/images/a.jpg', 'a.jpg'], ['https://x.test/p/b.png?w=9#z', 'b.png'], ['data:image/png;base64,AA/BB', ''], ['', '']])('names the picture of %s', (image, name) => expect(imageName(image)).toBe(name));
});
