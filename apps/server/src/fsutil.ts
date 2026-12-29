import { createHash, randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export const sha256 = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex');

export interface AtomicWriteOptions {
  /** Permissions for new files; existing files keep theirs. Default 0644. */
  mode?: number;
  /** Do not take over the permissions of the existing file (for own data under /data). */
  ignoreExistingMode?: boolean;
}

/**
 * Replace a file atomically: first write to a temporary file in the same folder and force it onto the disk,
 * then rename. Readers see either the old or the new content, never half of it.
 * Permissions and owner of an existing file are preserved where the system allows it (homepage often runs as a
 * different user). false: the file was written, but they are not what they were.
 * On an error the old file stays unchanged and the temporary file is removed.
 */
export async function atomicWriteFile(target: string, data: string | Buffer, opts: AtomicWriteOptions = {}): Promise<boolean> {
  const dir = path.dirname(target);
  const tmp = path.join(dir, `.${path.basename(target)}.${randomBytes(6).toString('hex')}.tmp`);
  let mode = opts.mode ?? 0o644;
  let owner: { uid: number; gid: number } | null = null;
  try {
    const st = await fs.stat(target);
    if (!opts.ignoreExistingMode) mode = st.mode & 0o7777;
    owner = { uid: st.uid, gid: st.gid };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  const fh = await fs.open(tmp, 'wx', mode);
  try {
    try {
      await fh.writeFile(data);
      await fh.sync();
    } finally {
      await fh.close();
    }
    let kept = await fs.chmod(tmp, mode).then(() => true, () => false);
    if (owner && !opts.ignoreExistingMode) {
      kept = await fs.chown(tmp, owner.uid, owner.gid).then(() => kept, () => false);
      if (!kept) kept = sameAccess(await fs.stat(tmp), { mode, ...owner }); // some file systems refuse the call although nothing would change
    } else kept = true;
    await fs.rename(tmp, target);
    return kept;
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw e;
  }
}

interface Access { mode: number; uid: number; gid: number }
export const sameAccess = (a: Access, b: Access): boolean => (a.mode & 0o7777) === (b.mode & 0o7777) && a.uid === b.uid && a.gid === b.gid;
export const accessLost = (name: string): string => `${name} was written, but its owner or permissions could not be kept: check that homepage can still read it`;

/** true if `child` lies in the folder `parent` (or is equal). Both must already be resolved. */
export function isInside(parent: string, child: string): boolean {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}
