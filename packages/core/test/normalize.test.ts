import { describe, expect, it } from 'vitest';
import { applyImportFile, comparableText, emptyConfig, readYaml } from '../src';
import { t } from './helpers';

describe('comparableText and readYaml', () => {
  it('resolves anchors and merge keys', () => {
    const text = comparableText('a.yaml', 'a: &x\n  k: 1\nb:\n  <<: *x\n  m: 2\n');
    expect(text).toContain('b:\n    k: 1\n    m: 2');
  });

  it('writes empty values empty instead of as "null"', () => {
    expect(comparableText('a.yaml', 'a:\nb: 1\n')).toBe('a:\nb: 1\n');
  });

  it('does not wrap long lines', () => {
    const long = 'x'.repeat(300);
    expect(comparableText('a.yaml', `a: ${long}\n`)).toBe(`a: ${long}\n`);
  });

  it('returns an empty text for empty or comment-only files', () => {
    expect(comparableText('a.yaml', '# nur Kommentar\n')).toBe('');
    expect(comparableText('a.yaml', '---\n')).toBe('');
  });

  it('reports duplicate keys with a line number', () => {
    expect(() => readYaml('a: 1\nb: 2\na: 3\n')).toThrow(/unique at line 3/);
  });

  it('reports tabs as indentation', () => {
    expect(() => readYaml('a:\n\tb: 1\n')).toThrow(/line 2/);
  });

  it('reports multiple documents in one file', () => {
    expect(() => readYaml('a: 1\n---\nb: 2\n')).toThrow();
  });
});

describe('import with invalid YAML', () => {
  it('does not change the configuration and reports the error with the line', () => {
    const cfg = emptyConfig() as any;
    const r = applyImportFile(cfg, 'services.yaml', '- Media:\n    - A:\n        href: x\n        href: y\n', t as never) as any;
    const err = r.msgs.find((m: any) => m.level === 'err');
    expect(err.text).toMatch(/import\.parseError/);
    expect(err.text).toMatch(/line 4/);
    expect(r.cfg.groups).toEqual([]);
  });
});

describe('comparableText', () => {
  it('ignores comments, quotes and indentation for YAML', () => {
    const a = '# Kopf\n- Media:\n  - "Sonarr":\n      href: "http://a"  # Hinweis\n';
    const b = '---\n- Media:\n    - Sonarr:\n        href: http://a\n';
    expect(comparableText('services.yaml', a)).toBe(comparableText('services.yaml', b));
  });

  it('recognizes real value changes', () => {
    const a = '- Media:\n    - Sonarr:\n        href: http://a\n';
    const b = '- Media:\n    - Sonarr:\n        href: http://b\n';
    expect(comparableText('services.yaml', a)).not.toBe(comparableText('services.yaml', b));
  });

  it('leaves CSS and invalid YAML unchanged', () => {
    expect(comparableText('custom.css', '/* x */ a{}')).toBe('/* x */ a{}');
    expect(comparableText('services.yaml', 'a: 1\na: 2\n')).toBe('a: 1\na: 2\n');
  });
});
