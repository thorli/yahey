import { describe, expect, it } from 'vitest';
import { queue } from '../src';

describe('queue', () => {
  it('runs overlapping calls one after another, each with the state the previous one left', async () => {
    const log: string[] = [];
    let stamp = 'a';
    const inOrder = queue();
    const save = () => inOrder(async () => {
      const seen = stamp;
      log.push(`start ${seen}`);
      await new Promise((r) => setTimeout(r, 10));
      stamp = seen + 'x';
      log.push(`end ${stamp}`);
    });
    await Promise.all([save(), save(), save()]);
    expect(log).toEqual(['start a', 'end ax', 'start ax', 'end axx', 'start axx', 'end axxx']);
  });

  it('keeps going after a failed call', async () => {
    const inOrder = queue();
    await expect(inOrder(async () => { throw new Error('first'); })).rejects.toThrow('first');
    expect(await inOrder(async () => 2)).toBe(2);
  });
});
