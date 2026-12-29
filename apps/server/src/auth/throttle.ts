export interface ThrottleOptions {
  /** Failed attempts per IP after which it is blocked */
  maxFailures: number;
  /** first block; doubles with every further failed attempt */
  baseLockMs: number;
  maxLockMs: number;
  /** Failed attempts per user account (all IPs together) after which the account is blocked briefly: slows down distributed guessing */
  accountMaxFailures: number;
  accountLockMs: number;
  /** Counters expire when nothing has gone wrong for this long */
  windowMs: number;
}

const DEFAULT_THROTTLE: ThrottleOptions = {
  maxFailures: 5, baseLockMs: 60_000, maxLockMs: 15 * 60_000, accountMaxFailures: 15, accountLockMs: 5 * 60_000, windowMs: 15 * 60_000,
};

interface Entry { failures: number; lastFailAt: number; lockedUntil: number }

/**
 * Brake for login attempts. After 5 failed attempts from one address, a block of 1, 2, 4 … up to 15 minutes applies.
 * An account is blocked for 5 minutes after 15 failed attempts from any addresses. Never permanently; the state
 * is kept in memory only, a server restart resets it.
 */
export class LoginThrottle {
  private byIp = new Map<string, Entry>();
  private byAccount = new Map<string, Entry>();

  constructor(private readonly o: ThrottleOptions = DEFAULT_THROTTLE, private readonly now: () => number = Date.now) {}

  private fresh(m: Map<string, Entry>, key: string): Entry {
    const t = this.now();
    let e = m.get(key);
    if (e && t - e.lastFailAt > this.o.windowMs && t >= e.lockedUntil) { m.delete(key); e = undefined; }
    return e ?? { failures: 0, lastFailAt: 0, lockedUntil: 0 };
  }

  /** Milliseconds until the next allowed login, 0 if allowed. */
  retryAfterMs(ip: string, account: string): number {
    const t = this.now();
    return Math.max(0, this.fresh(this.byIp, ip).lockedUntil - t, this.fresh(this.byAccount, account.toLowerCase()).lockedUntil - t);
  }

  /** Forget entries that expired without being asked for again (user names come from the network, so the maps must not grow forever) */
  private sweep(m: Map<string, Entry>): void {
    if (m.size < 1000) return;
    const t = this.now();
    for (const [k, e] of m) if (t - e.lastFailAt > this.o.windowMs && t >= e.lockedUntil) m.delete(k);
  }

  fail(ip: string, account: string): void {
    this.sweep(this.byIp); this.sweep(this.byAccount);
    const t = this.now();
    const i = this.fresh(this.byIp, ip);
    i.failures++; i.lastFailAt = t;
    if (i.failures >= this.o.maxFailures) i.lockedUntil = t + Math.min(this.o.baseLockMs * 2 ** (i.failures - this.o.maxFailures), this.o.maxLockMs);
    this.byIp.set(ip, i);

    const key = account.toLowerCase();
    const a = this.fresh(this.byAccount, key);
    a.failures++; a.lastFailAt = t;
    if (a.failures >= this.o.accountMaxFailures) { a.lockedUntil = t + this.o.accountLockMs; a.failures = 0; }
    this.byAccount.set(key, a);
  }

  success(ip: string, account: string): void {
    this.byIp.delete(ip);
    this.byAccount.delete(account.toLowerCase());
  }
}
