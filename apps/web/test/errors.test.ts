import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api';
import { signedOut } from '../src/auth';
import { rollbackText } from '../src/sync';

const t = (k: string) => k;

describe('rollbackText', () => {
  const failed = (rolledBack?: boolean) => new ApiError(500, 'publish-failed', 'disk full', undefined, { file: 'services.yaml', rolledBack });
  it('says whether the files are back as they were', () => {
    expect(rollbackText(failed(true), t)).toBe('publish.rolledBack');
    expect(rollbackText(failed(false), t)).toBe('publish.notRolledBack');
    expect(rollbackText(failed(), t)).toBe('publish.notRolledBack');
  });
  it('stays silent for other errors', () => {
    expect(rollbackText(new ApiError(404, 'not-found', 'x'), t)).toBe('');
    expect(rollbackText(new Error('offline'), t)).toBe('');
  });
});

describe('signedOut', () => {
  it('only a 401 means the session is over, not a network or server error', () => {
    expect(signedOut(new ApiError(401, 'unauthorized', ''))).toBe(true);
    expect(signedOut(new ApiError(500, 'internal', ''))).toBe(false);
    expect(signedOut(new TypeError('Failed to fetch'))).toBe(false);
  });
});
