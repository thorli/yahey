import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseLang } from '@hpe/core';
import { LANG_BUILTIN } from '../src/builtin-lang';
import { arrange, cardWidth, LABELS, NARROW, placeCard, shrink } from '../src/guide-layout';
import type { Box, LabelId, Shrunk } from '../src/guide-layout';
import { tourSteps } from '../src/guide-ui';

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src');
const all = [...tourSteps(true), ...tourSteps(false)];

describe('steps of the tour', () => {
  it('covers every area, without a server not what needs one', () => {
    expect(new Set(tourSteps(true).map((s) => s.nav))).toEqual(new Set(['dash', 'design', 'set', 'backups']));
    expect(tourSteps(true)).toHaveLength(14);
    expect(tourSteps(true).map((s) => s.view)).toContain('check');
    expect(tourSteps(false).map((s) => s.id)).not.toContain('publish');
    expect(tourSteps(false).some((s) => s.nav === 'backups')).toBe(false);
  });
  it('skipping leads to the first step of the next section', () => {
    const steps = tourSteps(true);
    steps.forEach((s, i) => { expect(s.next).toBeGreaterThan(i); if (steps[s.next]) expect(steps[s.next].title).not.toBe(s.title); });
  });
  it('every step and label has its texts and its place in the editor', () => {
    const code = ['nav', 'Editor', 'mainarea', 'header', 'sync', 'shell'].map((f) => fs.readFileSync(path.join(src, `${f}.tsx`), 'utf8')).join('');
    for (const at of [...all.map((s) => s.at), ...LABELS.filter((l) => l !== 'backups')]) expect(code, at).toContain(`data-guide="${at}"`);
    for (const lang of ['english', 'german']) {
      const { strings } = parseLang(LANG_BUILTIN[lang]);
      const keys = [...all.flatMap((s) => [`guide.${s.id}.title`, `guide.${s.id}.tour`]), ...LABELS.flatMap((l) => [`guide.${l}.title`, `guide.${l}.short`])];
      expect(keys.filter((k) => !strings[k]), lang).toEqual([]);
    }
  });
});

/* Rough copy of the real editor in its own coordinates; labels wrap like text of about 45 characters */
const heightOf = (_: LabelId, width: number) => 14 + 22 + 18.4 * Math.ceil(290 / (width - 22));
function editor(w: number, s: Shrunk, rail: boolean) {
  const box = (l: number, t: number, r: number, b: number): Box => ({ l: s.left + l * s.scale, t: s.top + t * s.scale, r: s.left + r * s.scale, b: s.top + b * s.scale });
  const x = rail ? 96 : 0, tabs = w >= 1400 ? 545 : 220, help = rail ? 110 : 110 + tabs;
  return {
    nav: rail ? box(0, 57, 96, s.height) : box(100, 10, 100 + tabs, 47), backups: rail ? box(4, 290, 92, 345) : box(100 + tabs * 0.8, 12, 98 + tabs, 45),
    help: box(help, 12, help + 32, 44), search: box(w - 500, 10, w - 460, 46), undo: box(w - 450, 12, w - 386, 44), publish: box(w - 330, 12, w - 160, 44),
    connection: box(w - 130, 12, w - 98, 44), settings: box(w - 90, 12, w - 58, 44), structure: box(x, 57, x + 250, s.height), form: box(x + 254, 57, x + 478, s.height),
    views: box(x + 530, 60, x + 780, 96), preview: box(x + 484, 97, w, s.height),
  } satisfies Record<LabelId, Box>;
}

describe('overview', () => {
  for (const rail of [false, true]) for (const [w, h] of [[1920, 1080], [1440, 900], [1280, 720], [1024, 768], [NARROW, 700]]) {
    it(`${w} x ${h}, navigation ${rail ? 'left' : 'on top'}: labels stay on the screen, apart from each other and off the editor`, () => {
      const s = shrink(w, h, LABELS, rail, heightOf);
      const { at, lines } = arrange(w, s, editor(w, s, rail), rail, heightOf);
      const boxes = LABELS.map((id) => ({ id, l: at[id]!.x, t: at[id]!.y, r: at[id]!.x + at[id]!.width, b: at[id]!.y + heightOf(id, at[id]!.width) }));
      const app = { id: 'editor', l: s.left, t: s.top, r: s.left + w * s.scale, b: s.top + s.height * s.scale };
      expect(lines).toHaveLength(LABELS.length);
      for (const b of boxes) expect([b.id, b.l >= 0 && b.t >= 0 && b.r <= w && b.b <= h]).toEqual([b.id, true]);
      const hits = [app, ...boxes].flatMap((a, i, list) => list.slice(i + 1).filter((b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b).map((b) => `${a.id}/${b.id}`));
      expect(hits).toEqual([]);
    });
  }
  it('leaves out what is not there', () => {
    const s = shrink(1440, 900, ['help', 'preview'], false, heightOf);
    const { help, preview } = editor(1440, s, false);
    expect(Object.keys(arrange(1440, s, { help, preview }, false, heightOf).at)).toEqual(['help', 'preview']);
  });
});

describe('card of the tour', () => {
  const at = (w: number, h: number, box: Box) => { const width = cardWidth(w, box), c = placeCard(w, h, box, width, 220); return { ...c, width }; };
  it('stands beside a column and below a button, on the screen', () => {
    expect(at(1440, 900, { l: 0, t: 57, r: 250, b: 900 })).toMatchObject({ x: 266, side: 'left' });
    expect(at(1440, 900, { l: 484, t: 97, r: 1440, b: 900 })).toMatchObject({ side: 'right' });
    const button = at(1024, 768, { l: 970, t: 12, r: 1002, b: 44 });
    expect([button.side, button.x + button.width <= 1024]).toEqual(['top', true]);
  });
  it('in a narrow window it leaves part of a tall target visible', () => {
    const box = { l: 0, t: 100, r: 390, b: 844 }, card = at(390, 844, box);
    expect(card.y + 220).toBeLessThanOrEqual(844);
    expect(card.bottom - box.t).toBeGreaterThan(100);
    expect(card.bottom).toBeLessThan(card.y);
  });
});
