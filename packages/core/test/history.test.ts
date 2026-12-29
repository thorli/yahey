import { describe, expect, it } from 'vitest';
import { History, changeSignature } from '../src/history';

const clock = () => { let t = 0; return { now: () => t, advance: (ms: number) => { t += ms; } }; };

describe('History', () => {
  it('goes back and forward step by step', () => {
    const h = new History<number>();
    h.record(1, 'a'); // 1 -> 2
    h.record(2, 'b'); // 2 -> 3
    expect(h.undo(3)).toBe(2);
    expect(h.undo(2)).toBe(1);
    expect(h.undo(1)).toBeUndefined();
    expect(h.redo(1)).toBe(2);
    expect(h.redo(2)).toBe(3);
    expect(h.redo(3)).toBeUndefined();
  });

  it('a new change discards the redo branch', () => {
    const h = new History<number>();
    h.record(1, 'a');
    h.undo(2);
    expect(h.canRedo).toBe(true);
    h.record(1, 'b');
    expect(h.canRedo).toBe(false);
  });

  it('merges changes to the same subject in quick succession', () => {
    const c = clock();
    const h = new History<string>(100, 1000, c.now);
    h.record('', 'feld'); c.advance(200);
    h.record('S', 'feld'); c.advance(200);
    h.record('So', 'feld');
    expect(h.undoCount).toBe(1);
    expect(h.undo('Son')).toBe('');
  });

  it('separates after the time window has passed', () => {
    const c = clock();
    const h = new History<string>(100, 1000, c.now);
    h.record('', 'feld'); c.advance(1500);
    h.record('S', 'feld');
    expect(h.undoCount).toBe(2);
  });

  it('separates for a different subject, even within the time window', () => {
    const c = clock();
    const h = new History<string>(100, 1000, c.now);
    h.record('a', 'x'); c.advance(100);
    h.record('b', 'y');
    expect(h.undoCount).toBe(2);
  });

  it('does not merge with the change before it after an undo', () => {
    const c = clock();
    const h = new History<number>(100, 1000, c.now);
    h.record(0, 'z'); c.advance(100); // a step that stays: with an empty history nothing could merge anyway
    h.record(1, 'a'); c.advance(100);
    h.undo(2); c.advance(100);
    h.record(1, 'a');
    expect(h.undoCount).toBe(2);
    expect(h.canRedo).toBe(false);
  });

  it('limits the depth', () => {
    const h = new History<number>(3, 1000, () => 0);
    for (let i = 0; i < 10; i++) h.record(i, 'x' + i);
    expect(h.undoCount).toBe(3);
    expect(h.undo(10)).toBe(9);
  });
});

describe('changeSignature', () => {
  const item = (id: string, name: string) => ({ id, name });
  // Unchanged parts stay the same object, as in the real state (immutable updates)
  const settings0 = { title: 'T' };
  const group2 = { id: 'g2', name: 'H', items: [item('z', 'Z')] };
  const widgets0: unknown[] = [];
  const cfgOf = (items: Array<{ id: string; name: string }>, extra: Record<string, unknown> = {}) => ({
    settings: settings0, groups: [{ id: 'g1', name: 'G', items }, group2], infoWidgets: widgets0, ...extra,
  });

  it('the same field on the same item gives the same description', () => {
    const i2 = item('i2', 'Rad');
    const a = cfgOf([item('i1', 'Son'), i2]);
    const b = cfgOf([item('i1', 'Sonar'), i2]);
    const c = { ...b, groups: [{ ...b.groups[0], items: [item('i1', 'Sonarr'), b.groups[0].items[1]] }, b.groups[1]] };
    expect(changeSignature(a, b)).toBe(changeSignature(b, c));
    expect(changeSignature(a, b)).toContain('i1');
  });

  it('distinguishes items, structure changes and areas', () => {
    const a = cfgOf([item('i1', 'A'), item('i2', 'B')]);
    const editI1 = { ...a, groups: [{ ...a.groups[0], items: [item('i1', 'A2'), a.groups[0].items[1]] }, a.groups[1]] };
    const editI2 = { ...a, groups: [{ ...a.groups[0], items: [a.groups[0].items[0], item('i2', 'B2')] }, a.groups[1]] };
    const removed = { ...a, groups: [{ ...a.groups[0], items: [a.groups[0].items[0]] }, a.groups[1]] };
    const settings = { ...a, settings: { title: 'U' } };
    const sigs = new Set([changeSignature(a, editI1), changeSignature(a, editI2), changeSignature(a, removed), changeSignature(a, settings)]);
    expect(sigs.size).toBe(4);
  });

  it('recognizes changes to the order and count of groups as structure', () => {
    const a = cfgOf([item('i1', 'A')]);
    const swapped = { ...a, groups: [a.groups[1], a.groups[0]] };
    expect(changeSignature(a, swapped)).toBe('groups:structure');
  });
});
