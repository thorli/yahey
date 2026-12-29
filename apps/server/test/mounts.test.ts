import { describe, expect, it } from 'vitest';
import { hostPathOf } from '../src/mounts';

const INFO = [
  '1250 1100 0:120 / / rw,relatime master:400 - overlay overlay rw,lowerdir=/var/lib/docker/overlay2/l/A',
  '1251 1250 0:123 / /proc rw,nosuid - proc proc rw',
  '1260 1250 8:1 /opt/homepage/config /config rw,relatime - ext4 /dev/sda1 rw',
  '1261 1250 8:1 /opt/yahey/data /data rw,relatime - ext4 /dev/sda1 rw',
  '1262 1250 8:1 /srv/my\\040icons /config/icons rw,relatime - ext4 /dev/sda1 rw',
  '1263 1250 0:55 / /scratch rw,nosuid - tmpfs tmpfs rw',
].join('\n');

describe('hostPathOf', () => {
  it('maps a mounted folder and the folders below it', () => {
    expect(hostPathOf(INFO, '/config')).toBe('/opt/homepage/config');
    expect(hostPathOf(INFO, '/config/logs/old')).toBe('/opt/homepage/config/logs/old');
  });
  it('adds the drive that Docker Desktop on Windows names as the source', () => {
    const windows = '1059 1035 0:87 /homelab/homepage/config /config rw,noatime - 9p C:\\134 rw,dirsync,aname=drvfs;path=C:\\;uid=0\n1060 1035 0:88 / /icons rw,noatime - 9p D:\\134 rw';
    expect(hostPathOf(windows, '/config/logs')).toBe('C:/homelab/homepage/config/logs');
    expect(hostPathOf(windows, '/icons/set')).toBe('D:/set');
  });
  it('takes the deepest mount and decodes spaces', () => { expect(hostPathOf(INFO, '/config/icons/set')).toBe('/srv/my icons/set'); });
  it('does not confuse a folder whose name only starts the same', () => { expect(hostPathOf(INFO, '/configs')).toBeNull(); });
  it('gives null for the container\'s own files, a tmpfs and an empty table', () => {
    expect(hostPathOf(INFO, '/app/web')).toBeNull();
    expect(hostPathOf(INFO, '/scratch/x')).toBeNull();
    expect(hostPathOf('', '/config')).toBeNull();
  });
});
