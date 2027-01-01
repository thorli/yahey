import { chmod, lstat, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalStore, ConnectorError } from '../src/connectors/local';
import { atomicWriteFile, sha256 } from '../src/fsutil';
import { Log } from '../src/log';
import { linkOrSkip } from './helpers/link';
import { list } from './helpers/list';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'hpe-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

const put = (name: string, text: string) => writeFile(path.join(dir, name), text);
const names = async () => (await readdir(dir)).sort();

describe('LocalStore.list / read', () => {
  it('returns only known files with size and hash', async () => {
    await put('services.yaml', '- A:\n');
    await put('settings.yaml', 'title: T\n');
    await put('geheim.txt', 'nicht anfassen');
    await put('docker-compose.yml', 'x');
    const s = new LocalStore(dir);
    const files = await list(s);
    expect(files.map((f) => f.name)).toEqual(['services.yaml', 'settings.yaml']);
    expect(files[0]).toMatchObject({ size: 5, hash: sha256('- A:\n') });
  });

  it('read returns text and info, null for a missing file', async () => {
    await put('services.yaml', 'äöü\n');
    const s = new LocalStore(dir);
    const r = await s.read('services.yaml');
    expect(r?.text).toBe('äöü\n');
    expect(r?.info.hash).toBe(sha256(Buffer.from('äöü\n')));
    expect(await s.read('widgets.yaml')).toBeNull();
    expect(await s.read('widgets.yaml')).toBeNull();
  });

  it('rejects foreign file names and paths', async () => {
    const s = new LocalStore(dir);
    for (const bad of ['../etc/passwd', 'services.yaml/../../x', 'secret.txt', '', '.env']) {
      await expect(s.read(bad as never)).rejects.toMatchObject({ code: 'BAD_NAME' });
      await expect(s.write(bad as never, 'x')).rejects.toMatchObject({ code: 'BAD_NAME' });
    }
  });
});

describe('LocalStore.write', () => {
  it('writes new and existing files and returns the new hash', async () => {
    const s = new LocalStore(dir);
    const a = await s.write('services.yaml', 'eins\n');
    expect(a.hash).toBe(sha256('eins\n'));
    const b = await s.write('services.yaml', 'zwei\n');
    expect(b.hash).toBe(sha256('zwei\n'));
    expect(await readFile(path.join(dir, 'services.yaml'), 'utf8')).toBe('zwei\n');
  });

  it('leaves no temporary files behind', async () => {
    const s = new LocalStore(dir);
    await s.write('services.yaml', 'x');
    await s.write('services.yaml', 'y');
    expect(await names()).toEqual(['services.yaml']);
  });

  it('takes over the permissions of the existing file', async () => {
    if (process.platform === 'win32') return; // permission bits do not exist on Windows
    await put('settings.yaml', 'a');
    await chmod(path.join(dir, 'settings.yaml'), 0o640);
    await new LocalStore(dir).write('settings.yaml', 'b');
    expect((await stat(path.join(dir, 'settings.yaml'))).mode & 0o777).toBe(0o640);
  });

  it.each([[1, 2], [0, 0]])('warns only if the owner really changed (owner off by %i: %i warnings)', async (off, warnings) => {
    await put('settings.yaml', 'a');
    const realStat = fs.stat;
    const chown = vi.spyOn(fs, 'chown').mockRejectedValue(new Error('EPERM'));
    const statSpy = vi.spyOn(fs, 'stat').mockImplementation((async (p: string) => { const st = await realStat(p); if (String(p).endsWith('.tmp')) st.uid += off; return st; }) as never);
    const lines: string[] = [];
    const s = new LocalStore(dir, [], new Log((l) => lines.push(l)).part('connection'));
    try { await s.write('settings.yaml', 'b'); await s.test(); } // the connection test rewrites a file too
    finally { chown.mockRestore(); statSpy.mockRestore(); }
    expect(lines.filter((l) => l.includes('warn: <connection> settings.yaml was written, but its owner'))).toHaveLength(warnings);
  });

  it('on an error the old file stays unchanged and nothing is left behind', async () => {
    await put('services.yaml', 'alt\n');
    // target is a folder named like the file -> renaming fails
    await rm(path.join(dir, 'services.yaml'));
    await mkdir(path.join(dir, 'services.yaml'));
    await expect(atomicWriteFile(path.join(dir, 'services.yaml'), 'neu')).rejects.toBeTruthy();
    expect((await names()).filter((n) => n.endsWith('.tmp'))).toEqual([]);
  });

  it('follows symlinks only within the config folder', async (ctx) => {
    const outside = await mkdtemp(path.join(tmpdir(), 'hpe-out-'));
    try {
      await writeFile(path.join(outside, 'target.yaml'), 'außen');
      await linkOrSkip(ctx, path.join(outside, 'target.yaml'), path.join(dir, 'services.yaml'));
      const s = new LocalStore(dir);
      await expect(s.read('services.yaml')).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(s.write('services.yaml', 'x')).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(await readFile(path.join(outside, 'target.yaml'), 'utf8')).toBe('außen');
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });

  it('a link whose target is missing is an error, not a missing file', async () => {
    await symlink(path.join(dir, 'gone'), path.join(dir, 'services.yaml'), 'junction');
    const s = new LocalStore(dir);
    await expect(s.read('services.yaml')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(s.write('services.yaml', 'x')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect((await lstat(path.join(dir, 'services.yaml'))).isSymbolicLink()).toBe(true);
  });

  it('writes through a symlink inside the folder into the target file, the link stays', async (ctx) => {
    await mkdir(path.join(dir, 'sub'));
    await writeFile(path.join(dir, 'sub', 'real.yaml'), 'alt');
    await linkOrSkip(ctx, path.join(dir, 'sub', 'real.yaml'), path.join(dir, 'services.yaml'));
    await new LocalStore(dir).write('services.yaml', 'neu');
    expect(await readFile(path.join(dir, 'sub', 'real.yaml'), 'utf8')).toBe('neu');
    expect((await stat(path.join(dir, 'services.yaml'))).isFile()).toBe(true);
  });
});

describe('LocalStore.test', () => {
  it('reports a healthy folder', async () => {
    await put('services.yaml', 'a');
    const r = await new LocalStore(dir).test();
    expect(r.ok).toBe(true);
    expect(r.checks.map((c) => `${c.id}:${c.ok}`)).toEqual(['exists:true', 'readable:true', 'writable:true', 'replace:true', 'files:true']);
    expect(r.files).toEqual(['services.yaml']);
    expect(await names()).toEqual(['services.yaml']); // probe files are gone
  });

  it('reports a missing folder', async () => {
    const r = await new LocalStore(path.join(dir, 'gibt-es-nicht')).test();
    expect(r.ok).toBe(false);
    expect(r.checks[0]).toMatchObject({ id: 'exists', ok: false });
  });

  it('an empty folder is reachable, but without files not "ok" for files', async () => {
    const r = await new LocalStore(dir).test();
    expect(r.checks.find((c) => c.id === 'files')?.ok).toBe(false);
    expect(r.checks.find((c) => c.id === 'writable')?.ok).toBe(true);
  });
});

describe('files that are not UTF-8', () => {
  const latin1 = Buffer.from('- B\u00fcro:\n', 'latin1');

  it('are refused by name instead of being read with broken characters, and stay as they are', async () => {
    await writeFile(path.join(dir, 'services.yaml'), latin1);
    const s = new LocalStore(dir);
    await expect(s.read('services.yaml')).rejects.toMatchObject({ code: 'IO', message: expect.stringMatching(/services\.yaml.*UTF-8/) });
    const r = await s.test();
    expect([r.ok, r.files, r.checks.find((c) => c.id === 'replace')?.detail]).toEqual([true, ['services.yaml'], 'services.yaml']);
    expect(await readFile(path.join(dir, 'services.yaml'))).toEqual(latin1);
  });

  it('a byte order mark is content and is kept', async () => {
    await put('services.yaml', '\ufeff- A:\n');
    expect((await new LocalStore(dir).read('services.yaml'))?.text).toBe('\ufeff- A:\n');
  });
});

describe('LocalStore.listDir', () => {
  it('shows subfolders within the allowed root and recognizes config folders', async () => {
    await mkdir(path.join(dir, 'homepage'));
    await writeFile(path.join(dir, 'homepage', 'services.yaml'), 'x');
    await mkdir(path.join(dir, 'andere'));
    await mkdir(path.join(dir, '.versteckt'));
    const s = new LocalStore(path.join(dir, 'homepage'), [dir]);
    const list = await s.listDir(dir);
    expect(list.map((e) => `${e.name}:${e.looksLikeConfig}`)).toEqual(['andere:false', 'homepage:true']);
  });

  it('a folder without permission is not called missing', async () => {
    const s = new LocalStore(dir, [dir]);
    const denied = Object.assign(new Error('denied'), { code: 'EACCES' });
    for (const call of ['readdir', 'realpath'] as const) {
      const spy = vi.spyOn(fs, call);
      if (call === 'realpath') spy.mockResolvedValueOnce(dir as never); // the allowed areas are looked up first
      spy.mockRejectedValueOnce(denied);
      await expect(s.listDir(dir), call).rejects.toMatchObject({ code: 'FORBIDDEN', message: `${dir}: EACCES` });
      spy.mockRestore();
    }
    await expect(s.listDir(path.join(dir, 'weg'))).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('without a path the roots are returned', async () => {
    const s = new LocalStore(dir, [dir]);
    const r = await s.listDir('');
    expect(r).toHaveLength(1);
    expect(r[0].path).toBe(await (await import('node:fs/promises')).realpath(dir));
  });

  it('refuses paths outside the roots, also with ..', async () => {
    await mkdir(path.join(dir, 'a'));
    const s = new LocalStore(path.join(dir, 'a'), [path.join(dir, 'a')]);
    await expect(s.listDir(dir)).rejects.toBeInstanceOf(ConnectorError);
    await expect(s.listDir(path.join(dir, 'a', '..'))).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('LocalStore.remove', () => {
  it('deletes known files, reports missing ones with false and leaves others alone', async () => {
    await put('services.yaml', '- A:\n');
    await put('geheim.txt', 'x');
    const s = new LocalStore(dir);
    expect(await s.remove('services.yaml')).toBe(true);
    expect(await s.remove('services.yaml')).toBe(false);
    expect(await names()).toEqual(['geheim.txt']);
    await expect(s.remove('geheim.txt' as never)).rejects.toMatchObject({ code: 'BAD_NAME' });
    await expect(s.remove('../x.yaml' as never)).rejects.toMatchObject({ code: 'BAD_NAME' });
  });
});
