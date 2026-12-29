import { describe, expect, it } from 'vitest';
import { BRIGHTNESS_STEPS, DEFAULT_CONFIG, DESIGN_TEMPLATES as templates, SATURATE_STEPS, applyImportFile, applyLook, applyTemplate, buildAll, emptyConfig, imageFilter, lookOf, templateCssId, withImageFilter, withTemplateCss } from '../src';
import { t } from './helpers';

const each = templates.map((x) => [x.id, x] as const);
const own = () => {
  const c = emptyConfig();
  return { ...c, settings: { ...c.settings, title: 'Mine', cardStyle: 'hairline', disableCollapse: true }, background: { ...c.background, image: '/images/own.jpg', blur: 'md' }, customCss: '.mine { color: red; }\n' };
};

describe('design templates', () => {
  it('has unique ids', () => {
    expect(new Set(templates.map((x) => x.id)).size).toBe(templates.length);
  });

  it.each(each)('%s uses only filter values that homepage applies', (_id, x) => {
    const bg = x.background;
    if (bg.saturate) expect(SATURATE_STEPS).toContain(bg.saturate);
    if (bg.brightness) expect(BRIGHTNESS_STEPS).toContain(bg.brightness);
    // homepage cannot combine cardBlur with the background filters
    if (x.settings.cardBlur) expect([bg.blur, bg.saturate, bg.brightness].some(Boolean)).toBe(false);
  });

  it.each(each)('%s survives writing and reading the files', (id, x) => {
    const cfg = applyTemplate(own(), id, false);
    const files = buildAll(cfg);
    const back = applyImportFile(emptyConfig(), 'settings.yaml', files['settings.yaml'], t).cfg;
    expect(back.settings).toMatchObject(x.settings);
    expect(back.background).toEqual(cfg.background);
    expect(files['custom.css']).toBe(cfg.customCss);
  });

  it('replaces the old look and leaves everything else', () => {
    const cfg = applyTemplate(own(), 'dracula', false);
    expect(cfg.settings).toMatchObject({ title: 'Mine', disableCollapse: true, color: 'gray', cardStyle: '' });
    expect(cfg.background).toEqual({ image: '', blur: '', saturate: '', brightness: '', opacity: '' });
    expect(applyTemplate(own(), 'glass', false).background).toMatchObject({ image: '/images/own.jpg', opacity: '80' });
  });

  it('keeps the own image on request, faint behind a design for a plain ground', () => {
    expect(applyTemplate(own(), 'dracula', true).background).toMatchObject({ image: '/images/own.jpg', opacity: '15' });
  });

  it('switching templates swaps the block, one without CSS removes it', () => {
    const second = applyTemplate(applyTemplate(own(), 'dracula', false), 'terminal', false).customCss;
    expect(templateCssId(second)).toBe('terminal');
    expect(second.match(/YAHEY! template: /g)).toHaveLength(1);
    expect(applyTemplate(applyTemplate(own(), 'dracula', false), 'basalt', false).customCss).toBe(own().customCss);
  });
});

describe('block in custom.css', () => {
  it.each(['', '.a{}', '.a{}\r\n.b{}\r\n', '@charset "utf-8";\n@import url("https://x.test/css2?a@400;500");\n.a{}', '/* c */ @import "a.css";', '$1 $& .a{}'])('adding and removing gives back %j', (css) => {
    const added = withTemplateCss(css, 'dracula');
    expect(templateCssId(added)).toBe('dracula');
    expect(withTemplateCss(added, '')).toBe(css);
  });

  it('comes after @import and before the own rules', () => {
    const css = withTemplateCss('@import url("https://x.test/css2?a@400;500");\n.a{}', 'dracula');
    expect(css.indexOf('@import')).toBe(0);
    expect(css.indexOf('/* YAHEY!')).toBe(css.indexOf('\n') + 1);
    expect(css.endsWith('.a{}')).toBe(true);
  });

  it('stays fast in a file full of comments', () => {
    const css = '/* ===== */\n/* Part */\n/* ===== */\n.a { color: red; }\n'.repeat(200);
    const start = performance.now();
    expect(withTemplateCss(css, 'dracula').endsWith(css)).toBe(true);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('cuts nothing when the end marker is missing', () => {
    const css = '/* YAHEY! template: dracula */\n.a{}\n.mine{}';
    expect(withTemplateCss(css, '')).toBe(css);
  });
});

describe('filter of the background image in custom.css', () => {
  it.each(['', '.a{}\n', '/* YAHEY! background filter */\n.mine{}\n'])('adding, changing and removing leaves the other rules of %j alone', (css) => {
    const added = withImageFilter(css, 'brightness(50%)');
    expect([added.startsWith(css), imageFilter(added)]).toEqual([true, 'brightness(50%)']);
    const changed = withImageFilter(added, 'blur(8px) brightness(75%)');
    expect([changed.match(/#background/g)?.length, imageFilter(changed)]).toEqual([1, 'blur(8px) brightness(75%)']);
    expect(withImageFilter(changed, '')).toBe(css);
  });

  it('knows its rule after the value was changed by hand, and no other one', () => {
    expect(imageFilter(withImageFilter('', 'brightness(50%)').replace('50%', '63%'))).toBe('brightness(63%)');
    expect(imageFilter('#background { filter: blur(2px); }')).toBe('');
  });

  it('starts on a line of its own and stays next to a template', () => {
    const css = withTemplateCss(withImageFilter('.a{}', 'brightness(50%)'), 'dracula');
    expect(css).toContain('.a{}\n/* YAHEY! background filter */\n#background { filter: brightness(50%); }\n');
    expect([templateCssId(css), imageFilter(css)]).toEqual(['dracula', 'brightness(50%)']);
  });
});

describe("the user's own templates", () => {
  const other = () => applyTemplate({ ...own(), customCss: '.other {}\n' }, templates.find((x) => x.css)!.id, false);

  it('brings the look back completely and touches nothing else', () => {
    const c = own();
    const saved = JSON.parse(JSON.stringify(lookOf(c, true)));
    const now = { ...other(), settings: { ...other().settings, title: 'Later', fullWidth: true } };
    const back = applyLook(now, saved);
    expect(lookOf(back, true)).toEqual(lookOf(c, true));
    expect([back.settings.title, back.settings.fullWidth]).toEqual(['Later', true]);
    expect(back.groups).toBe(now.groups);
  });

  it('without saved CSS own rules stay, those of another look go', () => {
    const now = { ...other(), customCss: withImageFilter(other().customCss, 'brightness(50%)') };
    expect(applyLook(now, lookOf(own(), false)).customCss).toBe('.other {}\n');
  });

  it('empty saved CSS empties the file', () => expect(applyLook(own(), { ...lookOf(own(), false), customCss: '' }).customCss).toBe(''));

  it('leaves out unknown keys and values of a wrong type', () => {
    const back = applyLook(own(), { settings: { theme: 5, title: 'x', useEqualHeights: 'yes' }, background: { image: true, other: 'x' } } as never);
    expect(back.settings).toMatchObject({ theme: DEFAULT_CONFIG.settings.theme, title: 'Mine', useEqualHeights: false });
    expect(back.background).toEqual(DEFAULT_CONFIG.background);
  });
});
