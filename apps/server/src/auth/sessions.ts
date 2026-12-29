import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { DataStore } from '../data-store';
import { SILENT } from '../log';
import type { Logger } from '../log';

export interface SessionRecord {
  /** SHA-256 of the token; the token itself only lives in the browser's cookie */
  id: string;
  userId: string;
  /** Value for the X-HPE-CSRF header */
  csrf: string;
  createdAt: number;
  lastSeen: number;
}

export interface SessionOptions {
  /** Sign out after this much inactivity */
  idleMs: number;
  /** hard upper limit since login */
  absoluteMs: number;
}

const DEFAULT_SESSION: SessionOptions = { idleMs: 8 * 3600_000, absoluteMs: 14 * 24 * 3600_000 };

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const FILE = 'sessions.json';

/** Sessions in memory, mirrored to /data/sessions.json so that a restart does not sign anyone out. */
export class SessionStore {
  private sessions = new Map<string, SessionRecord>();
  private dirty = false;
  private timer: NodeJS.Timeout | null = null;
  /* Writes run one after another; flush() always waits for all earlier ones */
  private writing: Promise<void> = Promise.resolve();

  constructor(
    private readonly data: DataStore,
    private readonly opts: SessionOptions = DEFAULT_SESSION,
    private readonly now: () => number = Date.now,
    private readonly log: Logger = SILENT,
  ) {}

  async load(): Promise<void> {
    const saved = await this.data.readJson<{ sessions: SessionRecord[] }>(FILE, { sessions: [] });
    for (const s of saved.sessions) if (!this.expired(s)) this.sessions.set(s.id, s);
  }

  private expired(s: SessionRecord): boolean {
    const t = this.now();
    return t - s.lastSeen > this.opts.idleMs || t - s.createdAt > this.opts.absoluteMs;
  }

  create(userId: string): { token: string; session: SessionRecord } {
    const token = randomBytes(32).toString('base64url');
    const t = this.now();
    const session: SessionRecord = { id: hashToken(token), userId, csrf: randomBytes(32).toString('base64url'), createdAt: t, lastSeen: t };
    this.sessions.set(session.id, session);
    this.markDirty(true);
    return { token, session };
  }

  /** Session for the token, if valid. An access extends the idle period. */
  get(token: string | undefined): SessionRecord | null {
    if (!token || token.length > 128) return null;
    const s = this.sessions.get(hashToken(token));
    if (!s) return null;
    if (this.expired(s)) { this.sessions.delete(s.id); this.markDirty(); return null; }
    // Noted at most once a minute so that not every request hits the disk
    if (this.now() - s.lastSeen > 60_000) { s.lastSeen = this.now(); this.markDirty(); }
    return s;
  }

  destroy(token: string | undefined): void {
    if (!token) return;
    if (this.sessions.delete(hashToken(token))) this.markDirty(true);
  }

  /** End all sessions of a user. */
  destroyUser(userId: string): void {
    let any = false;
    for (const [id, s] of this.sessions) if (s.userId === userId) { this.sessions.delete(id); any = true; }
    if (any) this.markDirty(true);
  }

  csrfOk(session: SessionRecord, presented: string | undefined): boolean {
    if (!presented) return false;
    const a = Buffer.from(session.csrf); const b = Buffer.from(presented);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  private markDirty(now = false) {
    this.dirty = true;
    if (now) this.save(); else this.saveIn(5000);
  }
  private saveIn(ms: number) {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.save(); }, ms);
    this.timer.unref?.();
  }
  private save() {
    this.flush().catch((e: Error) => {
      this.log.warn(`sessions could not be saved, after a restart a signed-out session could be valid again: ${e.message}`);
      this.saveIn(60_000);
    });
  }

  /** Writes if something changed and returns only once everything so far is on disk. */
  flush(): Promise<void> {
    this.writing = this.writing.then(async () => {
      if (!this.dirty) return;
      this.dirty = false;
      if (this.timer) { clearTimeout(this.timer); this.timer = null; }
      for (const s of [...this.sessions.values()]) if (this.expired(s)) this.sessions.delete(s.id);
      try {
        await this.data.writeJson(FILE, { sessions: [...this.sessions.values()] });
      } catch (e) {
        this.dirty = true;
        throw e;
      }
    });
    return this.writing.catch((e) => { this.writing = Promise.resolve(); throw e; });
  }
}
