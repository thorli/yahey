import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, DESIGN_TEMPLATES, newGroup, parseLang } from '@hpe/core';
import { LANG_BUILTIN } from '../src/builtin-lang';
import { columnsIdle, groupColumns, mapSelector, needsWide, previewZoom } from '../src/dashboard';

describe('templates in the editor', () => {
  it.each(Object.keys(LANG_BUILTIN))('every template has a name and a description in %s', (lang) => {
    const { strings } = parseLang(LANG_BUILTIN[lang]);
    expect(DESIGN_TEMPLATES.flatMap(({ id }) => [`tpl.${id}.name`, `tpl.${id}.desc`]).filter((k) => !strings[k])).toEqual([]);
  });

  it.each([
    ['html.dark', 'div:where(.hp-html).dark'], ['body', 'div:where(.hp-body)'], [':root', '.hp-html'],
    ['html > body .service-card', 'div:where(.hp-html) > div:where(.hp-body) .service-card'],
    ['.a, body::before', '.a, div:where(.hp-body)::before'], [':is(html, .b)', ':is(div:where(.hp-html), .b)'],
    ['.body, #html-x, .card.html', '.body, #html-x, .card.html'], ['body-widget', 'body-widget'],
  ])('%s points at the replica of the page', (from, to) => expect(mapSelector(from)).toBe(to));

  it('counts more columns than usual only on a large screen, as homepage does', () => {
    const s = { ...DEFAULT_CONFIG.settings, maxGroupColumns: 6, maxBookmarkGroupColumns: 8 };
    expect([700, 800, 1100, 1791, 1792].map((w) => groupColumns(w, 'service', s))).toEqual([1, 2, 3, 4, 6]);
    expect([700, 800, 1100, 1791, 1792].map((w) => groupColumns(w, 'bookmark', s))).toEqual([1, 4, 5, 6, 8]);
    expect(groupColumns(1920, 'service', DEFAULT_CONFIG.settings)).toBe(4);
  });

  it('shows a large monitor only for settings a laptop does not show', () => {
    const wide = (patch: object, kind: 'service' | 'bookmark' = 'service', n = 8) =>
      needsWide({ groups: Array.from({ length: n }, () => ({ ...newGroup('G', kind), style: 'columns' })), settings: { ...DEFAULT_CONFIG.settings, ...patch } });
    expect([wide({}), wide({ maxGroupColumns: 5 }), wide({ maxGroupColumns: 5 }, 'service', 3), wide({ fullWidth: true })]).toEqual([false, true, false, true]);
    expect([wide({}, 'bookmark'), wide({ maxBookmarkGroupColumns: 7 }, 'bookmark')]).toEqual([false, true]);
  });

  it('fits the page into the preview without enlarging it, and keeps a narrow one readable', () => {
    expect([500, 639, 960, 1920, 3000].map((pane) => previewZoom(pane, true))).toEqual([0.85, 0.85, 0.5, 1, 1]);
    expect([500, 640, 1024, 3000].map((pane) => previewZoom(pane, false))).toEqual([0.85, 0.7, 0.8, 1]);
  });

  it('says why the maximum of columns changes nothing', () => {
    const groups = (n: number, patch = {}) => Array.from({ length: n }, () => ({ ...newGroup('G'), style: 'columns', ...patch }));
    const idle = (g: ReturnType<typeof groups>) => columnsIdle('service', { groups: g, settings: DEFAULT_CONFIG.settings });
    expect(idle(groups(6, { style: 'row' }))).toBe('rows');
    expect(idle(groups(4))).toBe('few');
    expect(idle([])).toBe('few');
    expect(idle(groups(5))).toBeNull();
    expect(idle([...groups(3, { tab: 'A' }), ...groups(3, { tab: 'B' })])).toBe('few');
    expect(idle([...groups(3), ...groups(1, { style: 'row' }), ...groups(3)])).toBe('few');
  });
});
