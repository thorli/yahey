import { describe, expect, it } from 'vitest';
import { arrayMove, moveGroup, moveItem, moveItems, removeItems, reorderSubset } from '../src/reorder';

const item = (id: string) => ({ id });
const group = (id: string, kind: string, ids: string[]) => ({ id, kind, items: ids.map(item) });
const ids = (g: { items: Array<{ id: string }> }) => g.items.map((i) => i.id).join('');

describe('arrayMove', () => {
  it('moves forward and backward', () => {
    expect(arrayMove(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(arrayMove(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });
  it('does not change the input and ignores invalid positions', () => {
    const input = ['a', 'b'];
    arrayMove(input, 0, 1);
    expect(input).toEqual(['a', 'b']);
    expect(arrayMove(input, 5, 0)).toEqual(['a', 'b']);
    expect(arrayMove(input, 0, 99)).toEqual(['b', 'a']);
  });
});

describe('moveGroup', () => {
  const gs = [group('g1', 'service', ['a']), group('g2', 'service', ['b']), group('g3', 'bookmark', ['c'])];
  it('reorders groups', () => {
    expect(moveGroup(gs, 'g3', 0).map((g) => g.id)).toEqual(['g3', 'g1', 'g2']);
    expect(moveGroup(gs, 'g1', 1).map((g) => g.id)).toEqual(['g2', 'g1', 'g3']);
  });
  it('returns the same list when nothing changes', () => {
    expect(moveGroup(gs, 'g2', 1)).toBe(gs);
    expect(moveGroup(gs, 'unbekannt', 0)).toBe(gs);
  });
});

describe('several items at once', () => {
  /* Shown: g1 (a b), nested in it g4 (e f), then g2 (c) and g5 (x) */
  const gs = [group('g1', 'service', ['a', 'b']), group('g2', 'service', ['c']), { ...group('g4', 'service', ['e', 'f']), parent: 'g1' }, group('g5', 'service', ['x']), group('g3', 'bookmark', ['k', 'l'])];
  const all = (list: readonly typeof gs[number][]) => list.map((g) => ids(g)).join('|');

  it('moves from three groups to the end of a fourth, in the order shown', () => {
    const r = moveItems(gs, new Set(['c', 'f', 'a']), 'g5');
    expect(all(r)).toBe('b||e|xafc|kl');
    expect(r[4]).toBe(gs[4]);
  });
  it('items that are already in the target keep their place', () => {
    expect(all(moveItems(gs, new Set(['a', 'c']), 'g1'))).toBe('abc||ef|x|kl');
    expect(moveItems(gs, new Set(['a']), 'g1')).toBe(gs);
  });
  it('changes nothing for mixed kinds, a target of the other kind or an unknown target', () => {
    expect(moveItems(gs, new Set(['a', 'k']), 'g5')).toBe(gs);
    expect(moveItems(gs, new Set(['a']), 'g3')).toBe(gs);
    expect(moveItems(gs, new Set(['a']), 'nope')).toBe(gs);
    expect(moveItems(gs, new Set(), 'g5')).toBe(gs);
  });
  it('removes items of both kinds and keeps untouched groups', () => {
    const r = removeItems(gs, new Set(['a', 'f', 'k']));
    expect(all(r)).toBe('b|c|e|x|l');
    expect(r[1]).toBe(gs[1]);
  });
});

describe('moveItem', () => {
  const g1 = group('g1', 'service', ['a', 'b', 'c']);
  const g2 = group('g2', 'service', ['x', 'y']);
  const g3 = group('g3', 'bookmark', ['k']);
  const gs = [g1, g2, g3];

  it('moves within a group', () => {
    const r = moveItem(gs, 'a', 'g1', 2);
    expect(ids(r[0])).toBe('bca');
    expect(r[1]).toBe(g2);
    expect(r[2]).toBe(g3);
  });

  it('moves into another group of the same kind', () => {
    const r = moveItem(gs, 'b', 'g2', 1);
    expect(ids(r[0])).toBe('ac');
    expect(ids(r[1])).toBe('xby');
    expect(r[2]).toBe(g3);
  });

  it('appends if the index is past the end, and fills empty groups', () => {
    const empty = group('g4', 'service', []);
    expect(ids(moveItem([g1, empty], 'a', 'g4', 5)[1])).toBe('a');
    expect(ids(moveItem(gs, 'x', 'g1', 99)[0])).toBe('abcx');
  });

  it('forbids moving between service and bookmark groups', () => {
    expect(moveItem(gs, 'a', 'g3', 0)).toBe(gs);
    expect(moveItem(gs, 'k', 'g1', 0)).toBe(gs);
  });

  it('leaves the list unchanged if nothing happens or something is missing', () => {
    expect(moveItem(gs, 'b', 'g1', 1)).toBe(gs);
    expect(moveItem(gs, 'nix', 'g1', 0)).toBe(gs);
    expect(moveItem(gs, 'a', 'nix', 0)).toBe(gs);
  });

  it('loses and duplicates no entries', () => {
    let cur: readonly typeof g1[] = gs;
    const all = () => cur.flatMap((g) => g.items.map((i) => i.id)).sort().join('');
    const before = all();
    for (const [id, to, idx] of [['a', 'g2', 0], ['x', 'g1', 3], ['c', 'g2', 1], ['y', 'g1', 0]] as const) cur = moveItem(cur, id, to, idx);
    expect(all()).toBe(before);
  });
});

describe('reorderSubset', () => {
  const list = ['a', 'b', 'c', 'd', 'e'].map(id => ({ id }));
  const ids = (l: Array<{ id: string }>) => l.map(x => x.id).join('');
  it('reorders only the subset, the others stay in place', () => {
    // subset b, d, e: d before b
    expect(ids(reorderSubset(list, ['b', 'd', 'e'], 1, 0))).toBe('adcbe');
    expect(ids(reorderSubset(list, ['b', 'd', 'e'], 0, 2))).toBe('adceb');
  });
  it('loses and duplicates nothing, an invalid start index leaves everything', () => {
    expect(ids(reorderSubset(list, ['a', 'c'], 0, 1))).toBe('cbade');
    expect(ids(reorderSubset(list, ['a', 'c'], 9, 0))).toBe('abcde');
  });
});
