import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkPassword, hashPassword, verifyPassword } from '../src/auth/password';
import { SessionStore } from '../src/auth/sessions';
import { LoginThrottle } from '../src/auth/throttle';
import { DataStore } from '../src/data-store';
import { SILENT } from '../src/log';

const FAST = { N: 2 ** 10, r: 8, p: 1 };

describe('password hash', () => {
  it('verifies correct and wrong passwords', async () => {
    const h = await hashPassword('Ein gutes Passwort', FAST);
    expect((await verifyPassword('Ein gutes Passwort', h, FAST)).ok).toBe(true);
    expect((await verifyPassword('Ein gutes Passwort ', h, FAST)).ok).toBe(false);
    expect((await verifyPassword('', h, FAST)).ok).toBe(false);
  });

  it('stores parameters and salt in the hash, two hashes of the same password differ', async () => {
    const a = await hashPassword('geheimgeheim!', FAST);
    const b = await hashPassword('geheimgeheim!', FAST);
    expect(a).toMatch(/^scrypt\$1024\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(a).not.toBe(b);
    expect(a).not.toContain('geheimgeheim');
  });

  it('normalizes Unicode spellings (NFKC)', async () => {
    const h = await hashPassword('Äpfel-Birnen-123', FAST);
    expect((await verifyPassword('Äpfel-Birnen-123', h, FAST)).ok).toBe(true);
  });

  it('rejects broken or dangerous hashes without throwing', async () => {
    for (const bad of ['', 'x', 'scrypt$1$2$3', 'bcrypt$a$b$c$d$e', 'scrypt$1000$8$1$AA==$AA==', `scrypt$${2 ** 25}$8$1$AAAA$AAAA`, 'scrypt$1024$8$1$$']) {
      expect((await verifyPassword('x', bad, FAST)).ok, bad).toBe(false);
    }
  });

  it('reports when a hash with weaker parameters should be recomputed', async () => {
    const h = await hashPassword('Passwort für Test 1', FAST);
    expect(await verifyPassword('Passwort für Test 1', h, FAST)).toEqual({ ok: true, rehash: false });
    expect(await verifyPassword('Passwort für Test 1', h, { N: 2 ** 12, r: 8, p: 1 })).toEqual({ ok: true, rehash: true });
    expect((await verifyPassword('falsch', h, { N: 2 ** 12, r: 8, p: 1 })).rehash).toBe(false);
  });
});

describe('password rules', () => {
  it('requires length, but no character classes', () => {
    expect(checkPassword('kurz')).toBe('too-short');
    expect(checkPassword('1234567')).toBe('too-short');
    expect(checkPassword('x'.repeat(129))).toBe('too-long');
    expect(checkPassword('einlangeswortohnezahlen')).toBeNull();
    expect(checkPassword('korrekt pferd batterie klammer')).toBeNull();
    expect(checkPassword('ÄÖÜ-äöü-ßß-€€')).toBeNull();
  });

  it('rejects very common passwords, also with an appended number or exclamation mark', () => {
    for (const p of ['password', 'PASSWORD', 'Password1', 'passwort123', '12345678', 'qwertzuiop', 'password!', 'iloveyou2']) expect(checkPassword(p), p).toBe('too-common');
    expect(checkPassword('aaaaaaaaaa')).toBe('too-common');
  });

  it('rejects the user name as a password', () => {
    expect(checkPassword('Administrator-Konto', 'administrator-konto')).toBe('same-as-username');
    expect(checkPassword('Administrator-Konto', 'admin')).toBeNull();
  });

  it('counts characters, not bytes', () => {
    expect(checkPassword('äöüäöüäö')).toBeNull(); // 8 Zeichen, 16 Bytes
    expect(checkPassword('äöüäöüä')).toBe('too-short');
  });
});

describe('LoginThrottle', () => {
  const clock = () => { let t = 1_000_000; return { now: () => t, advance: (ms: number) => { t += ms; } }; };

  it('blocks after 5 failed attempts from one address and releases again after the period', () => {
    const c = clock(); const th = new LoginThrottle(undefined, c.now);
    for (let i = 0; i < 4; i++) { th.fail('1.1.1.1', 'admin'); expect(th.retryAfterMs('1.1.1.1', 'admin')).toBe(0); }
    th.fail('1.1.1.1', 'admin');
    expect(th.retryAfterMs('1.1.1.1', 'admin')).toBe(60_000);
    expect(th.retryAfterMs('2.2.2.2', 'admin')).toBe(0); // other address unaffected
    c.advance(60_001);
    expect(th.retryAfterMs('1.1.1.1', 'admin')).toBe(0);
  });

  it('doubles the block with every further failed attempt up to the upper limit', () => {
    const c = clock(); const th = new LoginThrottle(undefined, c.now);
    const locks: number[] = [];
    for (let i = 0; i < 12; i++) { th.fail('ip', 'admin'); locks.push(th.retryAfterMs('ip', 'admin')); c.advance(th.retryAfterMs('ip', 'admin') + 1); }
    expect(locks.slice(4, 9)).toEqual([60_000, 120_000, 240_000, 480_000, 900_000]);
    expect(Math.max(...locks)).toBe(900_000);
  });

  it('a successful attempt resets', () => {
    const c = clock(); const th = new LoginThrottle(undefined, c.now);
    for (let i = 0; i < 4; i++) th.fail('ip', 'admin');
    th.success('ip', 'admin');
    th.fail('ip', 'admin');
    expect(th.retryAfterMs('ip', 'admin')).toBe(0);
  });

  it('slows down distributed guessing: 15 failed attempts from many addresses block the account briefly', () => {
    const c = clock(); const th = new LoginThrottle(undefined, c.now);
    for (let i = 0; i < 15; i++) th.fail(`10.0.0.${i}`, 'Admin');
    expect(th.retryAfterMs('10.9.9.9', 'admin')).toBe(300_000); // case does not matter
    c.advance(300_001);
    expect(th.retryAfterMs('10.9.9.9', 'admin')).toBe(0);
  });

  it('counters expire after the observation period', () => {
    const c = clock(); const th = new LoginThrottle(undefined, c.now);
    for (let i = 0; i < 4; i++) th.fail('ip', 'admin');
    c.advance(16 * 60_000);
    th.fail('ip', 'admin');
    expect(th.retryAfterMs('ip', 'admin')).toBe(0);
  });
});

describe('LoginThrottle memory', () => {
  it('drops expired entries of names that never come back', () => {
    let t = 1_000_000;
    const th = new LoginThrottle(undefined, () => t);
    for (let i = 0; i < 1500; i++) th.fail('ip', `user${i}`);
    t += 16 * 60_000;
    th.fail('ip', 'again');
    expect((th as any).byAccount.size).toBeLessThan(10);
  });
});

describe('SessionStore', () => {
  let dir: string; let data: DataStore;
  beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'hpe-sess-')); data = new DataStore(dir); await data.init(); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });
  const clock = () => { let t = 1_000_000; return { now: () => t, advance: (ms: number) => { t += ms; } }; };
  const opts = { idleMs: 1000, absoluteMs: 5000 };

  it('creates sessions and finds them by token', () => {
    const s = new SessionStore(data, opts);
    const { token, session } = s.create('u1');
    expect(token.length).toBeGreaterThanOrEqual(43);
    expect(s.get(token)?.userId).toBe('u1');
    expect(s.get(token + 'x')).toBeNull();
    expect(s.get(undefined)).toBeNull();
    expect(session.csrf).not.toBe(token);
  });

  it('ends sessions after idle time and after the absolute period, activity extends the idle time', () => {
    const MIN = 60_000; // the last access is noted once a minute
    const c = clock(); const s = new SessionStore(data, { idleMs: 1000 * MIN, absoluteMs: 5000 * MIN }, c.now);
    const { token } = s.create('u1');
    c.advance(900 * MIN); expect(s.get(token)).not.toBeNull();
    c.advance(900 * MIN); expect(s.get(token)).not.toBeNull(); // 900 min since last activity
    c.advance(900 * MIN); expect(s.get(token)).not.toBeNull();
    c.advance(900 * MIN); expect(s.get(token)).not.toBeNull(); // 3600
    c.advance(900 * MIN); expect(s.get(token)).not.toBeNull(); // 4500
    c.advance(900 * MIN); expect(s.get(token)).toBeNull(); // 5400 > 5000 absolute, despite activity
    const { token: t2 } = s.create('u1');
    c.advance(1100 * MIN); expect(s.get(t2)).toBeNull(); // idle
  });

  it('saves steady use, so that a restart does not sign out an active user', async () => {
    let t = 1_000_000;
    const idle = { idleMs: 600_000, absoluteMs: 1e9 };
    const a = new SessionStore(data, idle, () => t);
    const { token } = a.create('u1');
    await a.flush();
    for (let i = 0; i < 40; i++) { t += 30_000; expect(a.get(token)).not.toBeNull(); }
    await a.flush();
    const b = new SessionStore(data, idle, () => t);
    await b.load();
    expect(b.get(token)).not.toBeNull();
  });

  it('destroy and destroyUser', () => {
    const s = new SessionStore(data, opts);
    const a = s.create('u1'); const b = s.create('u1'); const c = s.create('u2');
    s.destroy(a.token);
    expect(s.get(a.token)).toBeNull(); expect(s.get(b.token)).not.toBeNull();
    s.destroyUser('u1');
    expect(s.get(b.token)).toBeNull(); expect(s.get(c.token)).not.toBeNull();
  });

  it('stores only the hash of the token and loads after a restart', async () => {
    const s = new SessionStore(data, opts);
    const { token } = s.create('u1');
    await s.flush();
    const raw = await readFile(path.join(dir, 'sessions.json'), 'utf8');
    expect(raw).not.toContain(token);
    const s2 = new SessionStore(data, opts); await s2.load();
    expect(s2.get(token)?.userId).toBe('u1');
  });

  it('discards expired sessions when loading', async () => {
    const c = clock(); const s = new SessionStore(data, opts, c.now);
    const { token } = s.create('u1'); await s.flush();
    c.advance(2000);
    const s2 = new SessionStore(data, opts, c.now); await s2.load();
    expect(s2.get(token)).toBeNull();
  });

  it('says so when a sign-out cannot be saved, and saves it later', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const warn = vi.fn();
      const s = new SessionStore(data, opts, Date.now, { ...SILENT, warn });
      const { token } = s.create('u1'); await s.flush();
      const write = vi.spyOn(data, 'writeJson').mockRejectedValue(new Error('disk full'));
      s.destroy(token);
      await vi.waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining('disk full')));
      write.mockRestore();
      vi.advanceTimersByTime(60_000); await s.flush();
      const again = new SessionStore(data, opts); await again.load();
      expect(again.get(token)).toBeNull();
    } finally { vi.useRealTimers(); }
  });

  it('checks the CSRF token', () => {
    const s = new SessionStore(data, opts);
    const { session } = s.create('u1');
    expect(s.csrfOk(session, session.csrf)).toBe(true);
    expect(s.csrfOk(session, 'falsch')).toBe(false);
    expect(s.csrfOk(session, undefined)).toBe(false);
    expect(s.csrfOk(session, session.csrf + '0')).toBe(false);
  });
});
