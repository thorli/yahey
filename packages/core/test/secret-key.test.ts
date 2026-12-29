import { describe, expect, it } from 'vitest';
import { isPlainSecret, isSecretKey } from '../src';

describe('isSecretKey', () => {
  it.each(['key', 'apiKey', 'apikey', 'X-Api-Key', 'password', 'pass', 'token', 'access_token', 'secret', 'pin', 'Authorization', 'auth.token'])('%s is secret', (k) => expect(isSecretKey(k)).toBe(true));
  it.each(['username', 'url', 'keyword', 'monkey', 'tokens', 'keyFile', ''])('"%s" is not', (k) => expect(isSecretKey(k)).toBe(false));
});

describe('isPlainSecret', () => {
  it('only a value written out counts, no placeholder and nothing empty', () => {
    expect(isPlainSecret('key', 'abc')).toBe(true);
    expect(isPlainSecret('username', 'abc')).toBe(false);
    for (const v of ['', ' ', '{{HOMEPAGE_VAR_X}}', '{{HOMEPAGE_FILE_X}}', 'Bearer {{HOMEPAGE_VAR_X}}', '${API_KEY}']) expect(isPlainSecret('key', v)).toBe(false);
  });
});
