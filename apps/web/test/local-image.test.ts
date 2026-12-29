import { describe, expect, it } from 'vitest';
import { applyImportBatch, emptyConfig } from '@hpe/core';
import { fileNameFor, localImageUrl, imageChanged, imageUses, sameType } from '../src/local-image';

describe('localImageUrl', () => {
  const both = { icons: '/icons', images: '/images' };
  it('leads to the picture on the server when its folder is set', () => {
    expect(localImageUrl('/icons/a.png', both)).toBe('/api/images/icons/a.png');
    expect(localImageUrl('/icons/Mein Büro.png', both)).toBe('/api/images/icons/Mein%20B%C3%BCro.png');
    expect(localImageUrl(' /images/Bg_1.jpg ', both)).toBe('/api/images/images/Bg_1.jpg');
  });
  it('is null for a folder that is not set, other paths and full addresses', () => {
    expect(localImageUrl('/icons/a.png', { icons: '', images: '/images' })).toBeNull();
    for (const v of ['/icons/sub/a.png', '/icons/../x.png', '/icons/', '/other/a.png', 'https://example.com/icons/a.png', 'a.png', '']) expect(localImageUrl(v, both), v).toBeNull();
  });
});

describe('fileNameFor', () => {
  it('makes a name the server accepts', () => {
    expect(fileNameFor('Mein Größtes Büro (2).PNG')).toBe('mein-grosstes-buro-2.png');
    expect(fileNameFor('..hidden.svg')).toBe('hidden.svg');
    expect(fileNameFor('日本.webp')).toBe('image.webp');
    expect(fileNameFor('a'.repeat(200) + '.jpeg')).toBe('a'.repeat(80) + '.jpeg');
  });
  it('is null for files that are not pictures', () => {
    for (const n of ['a.html', 'a.png.exe', 'png', '']) expect(fileNameFor(n), n).toBeNull();
  });
});

describe('managing own pictures', () => {
  const load = (files: Record<string, string>) => applyImportBatch(emptyConfig(), Object.entries(files).map(([name, text]) => ({ name, text })), (k) => k).cfg;
  it('finds everything that uses a picture', () => {
    const cfg = load({
      'services.yaml': '- Media:\n    - NAS:\n        icon: /icons/a b.png\n    - Other:\n        icon: /icons/c.png\n    - Web:\n        icon: /icons/a%20b.png\n',
      'settings.yaml': 'favicon: /icons/a b.png\nbackground: /images/bg.png\nlayout:\n  Media:\n    icon: /icons/a b.png\n',
      'widgets.yaml': '- logo:\n    icon: /icons/a b.png\n',
    });
    expect(imageUses(cfg, '/icons/a b.png')).toEqual({ names: ['Media', 'NAS', 'Web', 'favicon', 'logo'], live: false });
    expect(imageUses(cfg, '/images/bg.png').names).toEqual(['background']);
    expect(imageUses(cfg, '/icons/none.png')).toEqual({ names: [], live: false });
    cfg.background.image = 'http://nas:3000/icons/a%20b.png?v=2';
    expect(imageUses(cfg, '/icons/a b.png').names).toContain('background');
    cfg.background.image = '';
    expect(imageUses(cfg, '/images/bg.png')).toEqual({ names: [], live: true });
  });
  it('a replaced picture gets a new address, the others keep theirs', () => {
    const dirs = { icons: '/icons', images: '' };
    imageChanged('/icons/x.png');
    expect(localImageUrl('/icons/x.png', dirs)).toBe('/api/images/icons/x.png?v=1');
    expect(localImageUrl('/icons/y.png', dirs)).toBe('/api/images/icons/y.png');
  });
  it('only the same type can take the place of a file', () => {
    expect([sameType('a.jpg', 'B.JPEG'), sameType('a.png', 'a.PNG'), sameType('a.png', 'a.jpg')]).toEqual([true, true, false]);
  });
});
