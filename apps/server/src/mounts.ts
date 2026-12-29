import { promises as fs } from 'node:fs';
import { posix } from 'node:path';

/* mountinfo writes space, tab, newline and backslash in a path as \040, \011, \012 and \134 */
const unescape = (s: string) => s.replace(/\\([0-7]{3})/g, (_, o: string) => String.fromCharCode(parseInt(o, 8)));

/**
 * The folder on the host behind a path inside the container, from the text of /proc/self/mountinfo, or null.
 * Each line names the folder that was mounted ("root", 4th field) and where it appears here (5th field).
 * shortcut: the root is relative to the file system it lies on, so a prefix like /volume1 on a NAS is missing;
 * the mount table does not hold it. A root of "/" (tmpfs, a whole disk) says nothing and gives null.
 * Docker Desktop on Windows names the drive ("C:\") as the source, so that one can be added.
 */
export function hostPathOf(mountinfo: string, containerPath: string): string | null {
  let best: { point: string; root: string } | null = null;
  for (const line of mountinfo.split('\n')) {
    const f = line.split(' ');
    if (f.length < 5) continue;
    const drive = /^[A-Za-z]:(?=\\?$)/.exec(unescape(f[f.indexOf('-', 6) + 2] ?? ''))?.[0] ?? '';
    const root = drive + unescape(f[3]);
    const point = unescape(f[4]);
    if (point === '/') continue; // the container's own file system, not a mounted folder
    if (containerPath !== point && !containerPath.startsWith(point + '/')) continue;
    if (!best || point.length >= best.point.length) best = { point, root }; // the deepest mount wins, a later one over an earlier one
  }
  if (!best || best.root === '/') return null;
  return posix.join(best.root, containerPath.slice(best.point.length));
}

/**
 * hostPathOf for this process; null outside a container (Docker and Podman each leave a marker file) or when the table
 * cannot be read. Without a container a mount is no "folder on the host": a btrfs subvolume would show up as /@home/….
 */
export async function hostPath(containerPath: string): Promise<string | null> {
  try {
    await fs.access('/.dockerenv').catch(() => fs.access('/run/.containerenv'));
    return hostPathOf(await fs.readFile('/proc/self/mountinfo', 'utf8'), containerPath);
  } catch { return null; }
}
