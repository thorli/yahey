import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { canMoveSecret, isPlainSecret, secretName, secretSteps } from '../src';

describe('moving a secret out of the files', () => {
  it('names the variable after the entry and avoids names in use', () => {
    expect(secretName('sonarr key', 'env')).toBe('HOMEPAGE_VAR_SONARR_KEY');
    expect(secretName('Küche X-Api-Key', 'file')).toBe('HOMEPAGE_FILE_KUCHE_X_API_KEY');
    expect(secretName('–', 'env')).toBe('HOMEPAGE_VAR_SECRET');
    const taken = '"{{HOMEPAGE_VAR_SONARR_KEY}}" "{{HOMEPAGE_FILE_SONARR_KEY_2}}" {{HOMEPAGE_VAR_SONARR_KEY_30}}';
    expect(secretName('sonarr key', 'env', taken)).toBe('HOMEPAGE_VAR_SONARR_KEY_3');
  });

  it('keeps values where homepage would break the YAML', () => {
    expect(['abc', "it's", 'a$b #c'].every(canMoveSecret)).toBe(true);
    expect(['a"b', 'a\\b', 'a\nb', ' a'].some(canMoveSecret)).toBe(false);
  });

  it('writes the lines for .env and for a Docker secret', () => {
    expect(secretSteps('HOMEPAGE_VAR_A', "it's $1", 'env')[0].text).toBe("HOMEPAGE_VAR_A='it\\'s $1'");
    const [shell, value, compose] = secretSteps('HOMEPAGE_FILE_A_KEY', "it's", 'file');
    expect(shell.text).toBe('mkdir -p secrets && read -r k && printf \'%s\' "$k" > secrets/a_key');
    expect(value.text).toBe("it's");
    expect(parse(compose.text)).toEqual({
      services: { homepage: { environment: { HOMEPAGE_FILE_A_KEY: '/run/secrets/a_key' }, secrets: ['a_key'] } },
      secrets: { a_key: { file: './secrets/a_key' } },
    });
    expect(isPlainSecret('key', '{{HOMEPAGE_FILE_A_KEY}}')).toBe(false);
  });
});
