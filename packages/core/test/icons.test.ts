import { describe, expect, it } from 'vitest';
import { ICON_SOURCES, iconQueryInput, isIconAddress, isIconName, parseIconName, sanitizeIconQuery, searchIcons, simpleIconsSlug } from '../src/icons';

const src = (id: string) => ICON_SOURCES.find((s) => s.id === id)!;

describe('icon addresses', () => {
  it('tells an icon name from everything a favicon can be', () => {
    for (const n of ['sonarr.png', 'sonarr', 'mdi-home', 'si-github-#ffffff', ' sh-homepage ']) expect(isIconName(n)).toBe(true);
    for (const a of ['', '/icons/a.png', 'icons/a.png', 'https://example.com/a.png', 'data:image/png;base64,AA==', '{{HOMEPAGE_VAR_X}}', 'homepage.ico']) expect(isIconName(a)).toBe(false);
  });
  it('reads source and search key from an icon name', () => {
    expect(parseIconName('mdi-shield')).toEqual({ source: 'mdi', key: 'shield' });
    expect(parseIconName('mdi-shield-home-#ff0000')).toEqual({ source: 'mdi', key: 'shield-home' });
    expect(parseIconName('si-github')).toEqual({ source: 'si', key: 'github' });
    expect(parseIconName('sh-homepage.svg')).toEqual({ source: 'sh', key: 'homepage' });
    expect(parseIconName(' home-assistant.png ')).toEqual({ source: 'png', key: 'home-assistant' });
    expect(parseIconName('sonarr')).toEqual({ source: 'png', key: 'sonarr' });
    for (const a of ['', '/icons/a.png', 'https://example.com/a.png', '{{HOMEPAGE_VAR_X}}']) expect(parseIconName(a)).toBeNull();
  });
  it('keeps an address while it is typed, sanitizes everything else', () => {
    for (const a of ['https:', 'https://', 'https://example.com/a_b.png?x=1', 'HTTP://nas.local:8080/i.svg', '/icons/my logo.png'.replace(' ', ''), '/']) expect(iconQueryInput(a)).toBe(a);
    expect(iconQueryInput('  https://example.com/a.png \n')).toBe('https://example.com/a.png');
    expect(iconQueryInput('Home Assistant')).toBe('home-assistant');
    expect(iconQueryInput('http')).toBe('http');
  });
  it('recognizes a complete address', () => {
    for (const a of ['https://example.com/a.png', 'http://10.0.0.2/i.svg', '/icons/logo.png']) expect(isIconAddress(a)).toBe(true);
    for (const a of ['', 'sonarr', 'https:', 'https://', '/', '//', 'ftp://x/y.png', 'mdi-server']) expect(isIconAddress(a)).toBe(false);
  });
});

describe('sanitizeIconQuery', () => {
  it('allows only lowercase letters, digits, hyphen and underscore', () => {
    expect(sanitizeIconQuery('Home Assistant')).toBe('home-assistant');
    expect(sanitizeIconQuery('Pi-hole')).toBe('pi-hole');
    expect(sanitizeIconQuery('FRITZ!Box')).toBe('fritzbox');
    expect(sanitizeIconQuery('Portainer Server')).toBe('portainer-server');
    expect(sanitizeIconQuery('Docker_Proxy 2')).toBe('docker_proxy-2');
    expect(sanitizeIconQuery('Ünïcode & Co.')).toBe('ncode-co-');
  });
  it('merges repeated hyphens and removes leading ones', () => {
    expect(sanitizeIconQuery('  a   b ')).toBe('a-b-');
    expect(sanitizeIconQuery('--x')).toBe('x');
    expect(sanitizeIconQuery('')).toBe('');
  });
});

describe('simpleIconsSlug', () => {
  it('builds the id like Simple Icons', () => {
    expect(simpleIconsSlug('GitHub')).toBe('github');
    expect(simpleIconsSlug('Node.js')).toBe('nodedotjs');
    expect(simpleIconsSlug('C++')).toBe('cplusplus');
    expect(simpleIconsSlug('AT&T')).toBe('atandt');
    expect(simpleIconsSlug('Citroën')).toBe('citroen');
  });
});

describe('reading sources', () => {
  it('Dashboard Icons: writes name.png', () => {
    const e = src('png').parse({ png: ['sonarr.png', 'home-assistant.png'], svg: ['sonarr.svg'] });
    expect(e.map((x) => x.value)).toEqual(['sonarr.png', 'home-assistant.png']);
    expect(e[0]).toMatchObject({ source: 'png', key: 'sonarr' });
  });
  it('Material Design: writes mdi-name and remembers keywords', () => {
    const e = src('mdi').parse([{ name: 'server-network', aliases: ['lan'], tags: ['Hardware'] }]);
    expect(e[0]).toMatchObject({ value: 'mdi-server-network', key: 'server-network' });
    expect(e[0].keywords).toContain('lan');
    expect(e[0].keywords).toContain('hardware');
  });
  it('Simple Icons: takes the slug or derives it from the title', () => {
    const e = src('si').parse([{ title: '.ENV', slug: 'dotenv' }, { title: 'GitHub' }]);
    expect(e.map((x) => x.value)).toEqual(['si-dotenv', 'si-github']);
  });
  it('selfh.st: PNG as sh-name, otherwise as SVG', () => {
    const e = src('sh').parse([{ Name: '2FAuth', Reference: '2fauth', PNG: 'Yes', Tags: 'auth,2fa' }, { Name: 'Nur SVG', Reference: 'nur-svg', PNG: 'No', SVG: 'Yes' }]);
    expect(e.map((x) => x.value)).toEqual(['sh-2fauth', 'sh-nur-svg.svg']);
    expect(e[0].keywords).toContain('2fa');
  });
  it('reads broken input without throwing', () => {
    for (const s of ICON_SOURCES) {
      expect(s.parse(null)).toEqual([]);
      expect(s.parse({})).toEqual([]);
      expect(s.parse([null, 1, 'x'])).toEqual([]);
    }
  });
});

describe('searchIcons', () => {
  const all = [
    ...src('png').parse({ png: ['sonarr.png', 'sonarr-4k.png', 'my-sonarr-tool.png', 'radarr.png'] }),
    ...src('mdi').parse([{ name: 'server', tags: ['sonarr-like'] }, { name: 'server-network' }]),
    ...src('si').parse([{ title: 'Sonarr', slug: 'sonarr' }]),
  ];
  it('ranks: exact, start, word start, contains, keyword', () => {
    const keys = searchIcons(all, 'sonarr').items.map((e) => `${e.source}:${e.key}`);
    expect(keys.slice(0, 2)).toEqual(['png:sonarr', 'si:sonarr']); // exact, order of the sources
    expect(keys.indexOf('png:sonarr-4k')).toBeLessThan(keys.indexOf('png:my-sonarr-tool'));
    expect(keys.indexOf('png:my-sonarr-tool')).toBeLessThan(keys.indexOf('mdi:server')); // Schlagwort zuletzt
  });
  it('an empty search returns nothing, is limited to limit and reports the total count', () => {
    expect(searchIcons(all, '').items).toEqual([]);
    const r = searchIcons(all, 'sonarr', 2);
    expect(r.items).toHaveLength(2);
    expect(r.total).toBeGreaterThan(2);
  });
  it('sanitizes the search like the input field', () => {
    expect(searchIcons(all, 'Sonarr 4K').items.map((e) => e.key)).toContain('sonarr-4k');
  });
});
