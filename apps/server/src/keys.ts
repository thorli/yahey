import { createHash } from 'node:crypto';
import { utils } from './ssh2-compat';
import type { DataStore } from './data-store';

const PRIVATE = 'keys/id_ed25519';
const PUBLIC = 'keys/id_ed25519.pub';

/** OpenSSH fingerprint of a public key line ("ssh-ed25519 AAAA… comment") */
export function publicKeyFingerprint(line: string): string {
  const blob = Buffer.from(line.trim().split(/\s+/)[1] ?? '', 'base64');
  return 'SHA256:' + createHash('sha256').update(blob).digest('base64').replace(/=+$/, '');
}

/**
 * Generate an ed25519 pair. In about every 300th case ssh2 delivers an unreadable pair (leading zero bytes get lost),
 * so every pair is read back before use and regenerated on errors.
 */
export function generateKeyPair(comment?: string): { public: string; private: string } {
  for (let i = 0; i < 50; i++) {
    const pair = utils.generateKeyPairSync('ed25519', comment ? { comment } : undefined);
    if (!(utils.parseKey(pair.public) instanceof Error) && !(utils.parseKey(pair.private) instanceof Error)) return pair;
  }
  throw new Error('The key pair could not be created');
}

/**
 * SSH key pair of the editor (ed25519). The private part stays on the server (permissions 0600) and is never output via
 * the API; only the public line for authorized_keys and its fingerprint.
 */
export class KeyStore {
  constructor(private readonly data: DataStore) {}

  async publicKey(): Promise<string | null> {
    const t = await this.data.readText(PUBLIC);
    return t ? t.trim() : null;
  }

  async privateKey(): Promise<string | null> {
    return this.data.readText(PRIVATE);
  }

  /** Creates a pair if none exists yet (or `regenerate` is set). */
  async ensure(regenerate = false): Promise<{ publicKey: string; fingerprint: string; created: boolean }> {
    const existing = await this.publicKey();
    if (existing && (await this.privateKey()) && !regenerate) return { publicKey: existing, fingerprint: publicKeyFingerprint(existing), created: false };
    const pair = generateKeyPair('homepage-editor');
    await this.data.writeText(PRIVATE, pair.private);
    await this.data.writeText(PUBLIC, pair.public.trim() + '\n');
    const publicKey = pair.public.trim();
    return { publicKey, fingerprint: publicKeyFingerprint(publicKey), created: true };
  }
}
