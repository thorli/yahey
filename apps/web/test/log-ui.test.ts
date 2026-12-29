import { describe, expect, it } from 'vitest';
import { asText, atLeast } from '../src/log-ui';

const e = (level: string, part = 'auth') => ({ t: 0, level, part, msg: 'x' });

describe('log page', () => {
  it('filters down to a level and always shows levels it does not know', () => {
    const all = ['error', 'warn', 'info', 'debug', 'verbose'].map((l) => e(l));
    expect(atLeast(all, 'warn').map((x) => x.level)).toEqual(['error', 'warn', 'verbose']);
    expect(atLeast(all, 'debug')).toHaveLength(5);
  });
  it('copies the lines as they are in the log', () => {
    expect(asText([e('info'), e('error', '')])).toBe('[1970-01-01T00:00:00.000Z] info: <auth> x\n[1970-01-01T00:00:00.000Z] error: x');
  });
});
