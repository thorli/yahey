import { randomBytes, randomUUID } from 'node:crypto';
import type { DataStore } from '../data-store';
import type { Logger } from '../log';
import { DEFAULT_SCRYPT, checkPassword, hashPassword, verifyPassword } from './password';
import type { PasswordProblem, ScryptParams } from './password';
import { LoginThrottle } from './throttle';
import { SessionStore } from './sessions';
import type { SessionRecord } from './sessions';

export type AuthErrorCode = 'invalid-credentials' | 'locked' | 'setup-done' | 'bad-input' | PasswordProblem;

export class AuthError extends Error {
  constructor(public readonly code: AuthErrorCode, message: string, public readonly retryAfterSec?: number) { super(message); }
}

export interface User { id: string; name: string; hash: string; createdAt: number; changedAt: number }
export interface PublicUser { id: string; name: string }

export interface Login { token: string; session: SessionRecord; user: PublicUser }

const FILE = 'auth.json';
const NAME_RE = /^[^\u0000-\u001f\u007f]{1,64}$/;
const publicUser = (u: User): PublicUser => ({ id: u.id, name: u.name });

/** Users, login and sessions. The data model supports several users; the editor creates exactly one. */
export class AuthService {
  private users: User[] = [];
  private dummyHash = '';
  private setupBusy = false;
  readonly sessions: SessionStore;
  readonly throttle: LoginThrottle;
  private readonly scrypt: ScryptParams;

  constructor(private readonly data: DataStore, opts: { sessions?: SessionStore; throttle?: LoginThrottle; scrypt?: ScryptParams; log?: Logger } = {}) {
    this.sessions = opts.sessions ?? new SessionStore(data, undefined, undefined, opts.log);
    this.throttle = opts.throttle ?? new LoginThrottle();
    this.scrypt = opts.scrypt ?? DEFAULT_SCRYPT;
  }

  async init(): Promise<void> {
    this.users = (await this.data.readJson<{ users: User[] }>(FILE, { users: [] })).users;
    await this.sessions.load();
    // Comparison hash for unknown users, so that "unknown user" takes as long as "wrong password"
    this.dummyHash = await hashPassword(randomBytes(12).toString('hex'), this.scrypt);
  }

  needsSetup(): boolean { return this.users.length === 0; }

  userById(id: string): PublicUser | null {
    const u = this.users.find((x) => x.id === id);
    return u ? publicUser(u) : null;
  }

  private validName(name: string): string {
    const n = String(name ?? '').trim();
    if (!NAME_RE.test(n)) throw new AuthError('bad-input', 'The username must be 1 to 64 characters long');
    return n;
  }

  private async save() { await this.data.writeJson(FILE, { users: this.users }); }

  /** Initial setup. Only possible while there is no user yet. */
  async setup(name: string, password: string): Promise<Login> {
    if (this.users.length > 0 || this.setupBusy) throw new AuthError('setup-done', 'Setup is already complete');
    this.setupBusy = true;
    try {
      const n = this.validName(name);
      const problem = checkPassword(password, n);
      if (problem) throw new AuthError(problem, 'Password not allowed');
      const t = Date.now();
      const user: User = { id: randomUUID(), name: n, hash: await hashPassword(password, this.scrypt), createdAt: t, changedAt: t };
      this.users.push(user);
      try { await this.save(); } catch (e) { this.users.pop(); throw e; } // not on disk, not set up
      return { ...this.sessions.create(user.id), user: publicUser(user) };
    } finally {
      this.setupBusy = false;
    }
  }

  async login(name: string, password: string, ip: string): Promise<Login> {
    const account = String(name ?? '').trim();
    const wait = this.throttle.retryAfterMs(ip, account);
    if (wait > 0) throw new AuthError('locked', 'Too many attempts', Math.ceil(wait / 1000));

    // Count the attempt before the slow check, so parallel guesses cannot all slip past the limit; success() resets it
    this.throttle.fail(ip, account);
    const user = this.users.find((u) => u.name.toLowerCase() === account.toLowerCase());
    const res = await verifyPassword(String(password ?? ''), user?.hash ?? this.dummyHash, this.scrypt);
    if (!user || !res.ok) throw new AuthError('invalid-credentials', 'Wrong username or password');
    if (res.rehash) { user.hash = await hashPassword(password, this.scrypt); user.changedAt = Date.now(); await this.save(); }
    this.throttle.success(ip, account);
    return { ...this.sessions.create(user.id), user: publicUser(user) };
  }

  /**
   * Change username and/or password. The current password is required. Afterwards all sessions of the
   * user are ended and a new one is created for the caller.
   */
  async changeAccount(userId: string, input: { currentPassword: string; newName?: string; newPassword?: string }, ip: string): Promise<Login> {
    const user = this.users.find((u) => u.id === userId);
    if (!user) throw new AuthError('bad-input', 'User not found');
    const wait = this.throttle.retryAfterMs(ip, user.name);
    if (wait > 0) throw new AuthError('locked', 'Too many attempts', Math.ceil(wait / 1000));
    this.throttle.fail(ip, user.name);
    const ok = (await verifyPassword(String(input.currentPassword ?? ''), user.hash, this.scrypt)).ok;
    if (!ok) throw new AuthError('invalid-credentials', 'Current password is wrong');
    this.throttle.success(ip, user.name);

    const newName = input.newName !== undefined ? this.validName(input.newName) : user.name;
    const before = { ...user };
    if (input.newPassword !== undefined && input.newPassword !== '') {
      const problem = checkPassword(input.newPassword, newName);
      if (problem) throw new AuthError(problem, 'Password not allowed');
      user.hash = await hashPassword(input.newPassword, this.scrypt);
    } else if (newName === user.name) {
      throw new AuthError('bad-input', 'Nothing to change');
    }
    user.name = newName;
    user.changedAt = Date.now();
    try { await this.save(); } catch (e) { Object.assign(user, before); throw e; } // what is not on disk does not apply
    this.sessions.destroyUser(user.id);
    return { ...this.sessions.create(user.id), user: publicUser(user) };
  }
}
