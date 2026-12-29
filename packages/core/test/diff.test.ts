import { describe, expect, it } from 'vitest';
import { collapseDiff, diffLines, summarizeDiff } from '../src/diff';

const text = (lines: string[]) => (lines.length ? lines.join('\n') + '\n' : '');
const apply = (d: ReturnType<typeof diffLines>, side: 'before' | 'after') =>
  d.filter((l) => l.type === 'same' || l.type === (side === 'before' ? 'del' : 'add')).map((l) => l.text);

describe('diffLines', () => {
  it('equal texts: only unchanged lines', () => {
    const d = diffLines('a\nb\nc\n', 'a\nb\nc\n');
    expect(d.every((l) => l.type === 'same')).toBe(true);
    expect(summarizeDiff(d)).toEqual({ added: 0, removed: 0, changed: false });
  });

  it('recognizes a changed line as a removal and an addition', () => {
    const d = diffLines('a\nb\nc\n', 'a\nB\nc\n');
    expect(d.map((l) => `${l.type}:${l.text}`)).toEqual(['same:a', 'del:b', 'add:B', 'same:c']);
  });

  it('recognizes inserted and deleted lines', () => {
    expect(summarizeDiff(diffLines('a\nc\n', 'a\nb\nc\n'))).toEqual({ added: 1, removed: 0, changed: true });
    expect(summarizeDiff(diffLines('a\nb\nc\n', 'a\nc\n'))).toEqual({ added: 0, removed: 1, changed: true });
  });

  it('empty sides', () => {
    expect(diffLines('', 'a\nb\n').map((l) => l.type)).toEqual(['add', 'add']);
    expect(diffLines('a\nb\n', '').map((l) => l.type)).toEqual(['del', 'del']);
    expect(diffLines('', '')).toEqual([]);
  });

  it('does not distinguish CRLF and LF', () => {
    expect(summarizeDiff(diffLines('a\r\nb\r\n', 'a\nb\n')).changed).toBe(false);
  });

  it('a trailing line break alone is not a change', () => {
    expect(summarizeDiff(diffLines('a\nb', 'a\nb\n')).changed).toBe(false);
  });

  it('reconstructs both sides (random texts)', () => {
    let seed = 7;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let run = 0; run < 40; run++) {
      const pool = ['a', 'b', 'c', 'd', 'e', 'f'];
      const make = () => Array.from({ length: Math.floor(rnd() * 25) }, () => pool[Math.floor(rnd() * pool.length)]);
      const a = make(); const b = make();
      const d = diffLines(text(a), text(b));
      expect(apply(d, 'before')).toEqual(a);
      expect(apply(d, 'after')).toEqual(b);
    }
  });

  it('stays fast for large files with a small change', () => {
    const base = Array.from({ length: 4000 }, (_, i) => `zeile ${i}`);
    const changed = [...base]; changed[2000] = 'geändert';
    const t0 = performance.now();
    const d = diffLines(text(base), text(changed));
    expect(performance.now() - t0).toBeLessThan(500);
    expect(summarizeDiff(d)).toEqual({ added: 1, removed: 1, changed: true });
  });
});

describe('collapseDiff', () => {
  it('keeps context around changes and collapses the rest', () => {
    const before = Array.from({ length: 20 }, (_, i) => `z${i}`);
    const after = [...before]; after[10] = 'neu';
    const blocks = collapseDiff(diffLines(text(before), text(after)), 2);
    expect(blocks.map((b) => (b.kind === 'skip' ? `skip ${b.count}` : `lines ${b.lines.length}`))).toEqual(['skip 8', 'lines 6', 'skip 7']);
  });

  it('without a change there is a single skip block', () => {
    expect(collapseDiff(diffLines('a\nb\n', 'a\nb\n'))).toEqual([{ kind: 'skip', count: 2 }]);
  });
});
