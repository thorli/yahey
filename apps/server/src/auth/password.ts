import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';

export interface ScryptParams { N: number; r: number; p: number }

/**
 * scrypt with 64 MiB of memory (N=2^16, r=8, p=1), within the OWASP recommendation and still quick
 * on a Raspberry Pi (under one second). The parameters are stored in the hash, older hashes remain verifiable.
 */
export const DEFAULT_SCRYPT: ScryptParams = { N: 2 ** 16, r: 8, p: 1 };
const KEYLEN = 64;

const derive = (password: string, salt: Buffer, { N, r, p }: ScryptParams): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    // maxmem generously above the actual need (128 * N * r), otherwise Node rejects large parameters
    scryptCb(password.normalize('NFKC'), salt, KEYLEN, { N, r, p, maxmem: 256 * N * r }, (err, key) => (err ? reject(err) : resolve(key)));
  });

export async function hashPassword(password: string, params: ScryptParams = DEFAULT_SCRYPT): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, params);
  return `scrypt$${params.N}$${params.r}$${params.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export interface VerifyResult { ok: boolean; /** hash was created with weaker parameters than the default: recompute and store it */ rehash: boolean }

export async function verifyPassword(password: string, stored: string, current: ScryptParams = DEFAULT_SCRYPT): Promise<VerifyResult> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return { ok: false, rehash: false };
  const [N, r, p] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  if (![N, r, p].every((n) => Number.isInteger(n) && n > 0) || N > 2 ** 20 || (N & (N - 1)) !== 0) return { ok: false, rehash: false };
  const salt = Buffer.from(parts[4], 'base64');
  const expected = Buffer.from(parts[5], 'base64');
  if (!salt.length || expected.length !== KEYLEN) return { ok: false, rehash: false };
  const actual = await derive(password, salt, { N, r, p });
  const ok = timingSafeEqual(actual, expected);
  return { ok, rehash: ok && (N < current.N || r < current.r || p < current.p) };
}

/* ---------------------------------------------------------------- Rules */

export type PasswordProblem = 'too-short' | 'too-long' | 'too-common' | 'same-as-username';

/** Very common passwords of 8 characters or more (shorter ones fail the minimum length anyway). */
const COMMON = new Set([
  'password', 'password1', 'password12', 'password123', 'passw0rd', 'p@ssw0rd', 'p@ssword', '12345678', '123456789', '1234567890',
  '11111111', '00000000', '87654321', '987654321', 'qwertyui', 'qwerty123', 'qwertyuiop', 'asdfghjk', 'asdfghjkl', '1q2w3e4r',
  '1q2w3e4r5t', 'qazwsxedc', 'zaq12wsx', 'abc12345', 'abcd1234', 'abcdefgh', 'iloveyou', 'sunshine', 'princess', 'football',
  'baseball', 'trustno1', 'welcome1', 'welcome123', 'letmein1', 'letmein123', 'monkey123', 'dragon123', 'master123', 'login123',
  'admin123', 'administrator', 'adminadmin', 'changeme', 'changeme123', 'default1', 'testtest', 'test1234', 'user1234', 'guest123',
  'homepage', 'homepage1', 'homelab1', 'homelab123', 'raspberry', 'raspberrypi', 'synology', 'docker123', 'passwort', 'passwort1',
  'passwort123', 'hallo123', 'hallo1234', 'sommer123', 'winter123', 'schatz123', 'geheim123', 'geheimgeheim', 'qwertzui', 'qwertz123',
  'qwertzuiop', 'asdf1234', 'fussball', 'sonnenschein', 'liebe123', 'wien1234', 'wien2024', 'passwort2024', 'password2024',
]);

const normalizeForList = (pw: string) => pw.toLowerCase().normalize('NFKC');

/**
 * Checks a new password. Deliberately no requirement for upper/lower case, digits or special characters
 * (current NIST SP 800-63B and OWASP recommendation): length counts, plus rejection of very common passwords.
 */
export function checkPassword(password: string, username = ''): PasswordProblem | null {
  const chars = [...password.normalize('NFKC')].length;
  if (chars < 8) return 'too-short';
  if (chars > 128) return 'too-long';
  const lower = normalizeForList(password);
  const stripped = lower.replace(/[0-9!?.#_-]+$/, '');
  if (COMMON.has(lower) || (stripped.length >= 6 && COMMON.has(stripped))) return 'too-common';
  if (/^(.)\1+$/.test(lower)) return 'too-common';
  if (username && lower === normalizeForList(username)) return 'same-as-username';
  return null;
}
