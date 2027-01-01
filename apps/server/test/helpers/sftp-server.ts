import fs from 'node:fs';
import { generateKeyPair } from '../../src/keys';
import { createServer } from 'node:net';
import path from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { Server, utils } from '../../src/ssh2-compat';
import type { SFTPWrapper } from '../../src/ssh2-compat';
import { algoOf, fingerprintOf } from '../../src/connectors/ssh';

const { STATUS_CODE, flagsToString } = utils.sftp;

export interface TestSftpServer {
  port: number;
  /** as stored by the editor: host key of the test server */
  hostKey: { algo: string; fingerprint: string };
  /** how often a client tried to log in (0 = never got that far) */
  authAttempts: () => number;
  connections: () => number;
  /** ends the SFTP channels, the connections stay */
  endChannels: () => void;
  close: () => Promise<void>;
}

/**
 * Small SFTP server for tests. `root` is the server's root directory ("/"); a client sees `/config`
 * as `<root>/config`. There is deliberately no posix-rename extension: this exercises the fallback path (delete, rename),
 * and renaming onto an existing file fails like with SFTP version 3.
 */
export async function startSftpServer(opts: { root: string; authorizedKey: string; home?: string; /** answers a command with its exit code and what it prints */ exec?: (command: string) => { code: number; stdout?: string; stderr?: string }; /** nothing can be created in or below these paths */ readOnly?: string[]; /** told about every chmod by path */ onMode?: (path: string, mode: number) => void }): Promise<TestSftpServer> {
  const hostPair = generateKeyPair();
  const hostPub = utils.parseKey(hostPair.public);
  if (hostPub instanceof Error) throw hostPub;
  const hostBlob = hostPub.getPublicSSH();
  // authorizedKey '*' (for manual experiments only): any key with a valid signature is accepted
  const anyKey = opts.authorizedKey === '*';
  const allowed = anyKey ? null : utils.parseKey(opts.authorizedKey);
  if (allowed instanceof Error) throw allowed;
  const home = opts.home ?? '/home/editor';
  fs.mkdirSync(path.join(opts.root, home), { recursive: true });

  let attempts = 0; let conns = 0;
  const clients = new Set<{ end(): void }>(); const channels = new Set<SFTPWrapper>();
  const real = (p: string) => path.join(opts.root, path.posix.normalize('/' + p));
  const locked = (p: string) => !!opts.readOnly?.some((d) => p.startsWith(d + '/'));
  const virt = (abs: string) => '/' + path.relative(opts.root, abs).split(path.sep).join('/');
  const attrsOf = (st: fs.Stats) => ({ mode: st.mode, uid: st.uid, gid: st.gid, size: st.size, atime: Math.floor(st.atimeMs / 1000), mtime: Math.floor(st.mtimeMs / 1000) });

  const server = new Server({ hostKeys: [hostPair.private] }, (client) => {
    conns++;
    clients.add(client);
    client.on('close', () => clients.delete(client));
    client.on('authentication', (ctx) => {
      attempts++;
      if (ctx.method === 'none') return ctx.reject(['publickey']);
      if (ctx.method !== 'publickey') return ctx.reject(['publickey']);
      const key = ctx.key;
      const presented = anyKey ? utils.parseKey(key.algo + ' ' + Buffer.from(key.data).toString('base64')) : allowed!;
      if (presented instanceof Error) return ctx.reject(['publickey']);
      const a = Buffer.from(key.data); const b = Buffer.from(presented.getPublicSSH());
      const same = key.algo === presented.type && a.length === b.length && timingSafeEqual(a, b);
      if (!same) return ctx.reject(['publickey']);
      if (ctx.signature && presented.verify(ctx.blob!, ctx.signature, ctx.hashAlgo) !== true) return ctx.reject(['publickey']);
      ctx.accept();
    });
    client.on('error', () => {});
    client.on('ready', () => {
      client.on('session', (accept) => {
        const session = accept();
        session.on('exec', (acceptExec, _reject, info) => {
          const { code, stdout = 'homepage\n', stderr } = opts.exec?.(info.command) ?? { code: 127, stderr: 'not found' };
          const ch = acceptExec();
          ch.write(stdout); if (stderr) ch.stderr.write(stderr);
          ch.exit(code); ch.end();
        });
        session.on('sftp', (acceptSftp) => serve(acceptSftp()));
      });
    });
  });

  function serve(sftp: SFTPWrapper) {
    channels.add(sftp);
    const handles = new Map<string, { fd?: number; dir?: string; sent?: boolean }>();
    let next = 0;
    const newHandle = (h: { fd?: number; dir?: string }) => { const id = String(next++); handles.set(id, h); return Buffer.from(id); };
    const get = (b: Buffer) => handles.get(b.toString());
    const status = (id: number, code: number) => sftp.status(id, code);
    const ioErr = (id: number, e: NodeJS.ErrnoException) => status(id, e.code === 'ENOENT' ? STATUS_CODE.NO_SUCH_FILE : e.code === 'EACCES' || e.code === 'EPERM' ? STATUS_CODE.PERMISSION_DENIED : STATUS_CODE.FAILURE);

    sftp.on('REALPATH', (id: number, p: string) => {
      const v = p === '.' || p === '' ? home : path.posix.normalize(p);
      const answer = (out: string) => sftp.name(id, [{ filename: out, longname: out, attrs: {} as never }]);
      fs.realpath(real(v), (err, r) => {
        if (!err) return answer(virt(r));
        if (err.code !== 'ENOENT') return ioErr(id, err);
        /* like OpenSSH: when only the last part of the path is missing, realpath still answers */
        fs.realpath(real(path.posix.dirname(v)), (e2, d) => (e2 ? ioErr(id, e2) : answer(path.posix.join(virt(d), path.posix.basename(v)))));
      });
    });
    const doStat = (id: number, p: string) => fs.stat(real(p), (err, st) => (err ? ioErr(id, err) : sftp.attrs(id, attrsOf(st))));
    sftp.on('STAT', doStat);
    sftp.on('LSTAT', (id: number, p: string) => fs.lstat(real(p), (err, st) => (err ? ioErr(id, err) : sftp.attrs(id, attrsOf(st)))));
    sftp.on('FSTAT', (id: number, h: Buffer) => { const x = get(h); if (x?.fd === undefined) return status(id, STATUS_CODE.FAILURE); fs.fstat(x.fd, (err, st) => (err ? ioErr(id, err) : sftp.attrs(id, attrsOf(st)))); });
    sftp.on('OPENDIR', (id: number, p: string) => fs.stat(real(p), (err, st) => (err ? ioErr(id, err) : st.isDirectory() ? sftp.handle(id, newHandle({ dir: real(p) })) : status(id, STATUS_CODE.FAILURE))));
    sftp.on('READDIR', (id: number, h: Buffer) => {
      const x = get(h);
      if (!x?.dir) return status(id, STATUS_CODE.FAILURE);
      if (x.sent) return status(id, STATUS_CODE.EOF);
      x.sent = true;
      fs.readdir(x.dir, { withFileTypes: true }, (err, list) => {
        if (err) return ioErr(id, err);
        const names = list.map((e) => ({ filename: e.name, longname: e.name, attrs: attrsOf(fs.statSync(path.join(x.dir!, e.name))) }));
        sftp.name(id, names);
      });
    });
    sftp.on('OPEN', (id: number, filename: string, flags: number) => {
      const f = flagsToString(flags) || 'r';
      if (f !== 'r' && locked(filename)) return status(id, STATUS_CODE.PERMISSION_DENIED);
      fs.open(real(filename), f, 0o644, (err, fd) => (err ? (err.code === 'EEXIST' ? status(id, STATUS_CODE.FAILURE) : ioErr(id, err)) : sftp.handle(id, newHandle({ fd }))));
    });
    sftp.on('READ', (id: number, h: Buffer, offset: number, length: number) => {
      const x = get(h); if (x?.fd === undefined) return status(id, STATUS_CODE.FAILURE);
      const buf = Buffer.alloc(length);
      fs.read(x.fd, buf, 0, length, offset, (err, n) => (err ? ioErr(id, err) : n === 0 ? status(id, STATUS_CODE.EOF) : sftp.data(id, buf.subarray(0, n))));
    });
    sftp.on('WRITE', (id: number, h: Buffer, offset: number, data: Buffer) => {
      const x = get(h); if (x?.fd === undefined) return status(id, STATUS_CODE.FAILURE);
      fs.write(x.fd, data, 0, data.length, offset, (err) => (err ? ioErr(id, err) : status(id, STATUS_CODE.OK)));
    });
    sftp.on('CLOSE', (id: number, h: Buffer) => { const x = get(h); handles.delete(h.toString()); if (x?.fd !== undefined) fs.close(x.fd, () => status(id, STATUS_CODE.OK)); else status(id, STATUS_CODE.OK); });
    const setMode = (target: string, id: number, attrs: { mode?: number }) => {
      if (attrs.mode === undefined) return status(id, STATUS_CODE.OK);
      fs.chmod(target, attrs.mode & 0o7777, (err) => (err ? ioErr(id, err) : status(id, STATUS_CODE.OK)));
    };
    sftp.on('SETSTAT', (id: number, p: string, attrs: { mode?: number }) => { if (attrs.mode !== undefined) opts.onMode?.(p, attrs.mode & 0o777); setMode(real(p), id, attrs); });
    sftp.on('FSETSTAT', (id: number) => { status(id, STATUS_CODE.OK); });
    sftp.on('MKDIR', (id: number, p: string) => { if (locked(p)) return status(id, STATUS_CODE.PERMISSION_DENIED); fs.mkdir(real(p), (err) => (err ? ioErr(id, err) : status(id, STATUS_CODE.OK))); });
    sftp.on('REMOVE', (id: number, p: string) => fs.unlink(real(p), (err) => (err ? ioErr(id, err) : status(id, STATUS_CODE.OK))));
    sftp.on('RENAME', (id: number, from: string, to: string) => {
      // SFTP v3: renaming onto an existing file fails
      if (fs.existsSync(real(to))) return status(id, STATUS_CODE.FAILURE);
      fs.rename(real(from), real(to), (err) => (err ? ioErr(id, err) : status(id, STATUS_CODE.OK)));
    });
  }

  const port = await new Promise<number>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve((server.address() as { port: number }).port));
  });
  return {
    port,
    hostKey: { algo: algoOf(hostBlob), fingerprint: fingerprintOf(hostBlob) },
    authAttempts: () => attempts,
    connections: () => conns,
    endChannels: () => { channels.forEach((c) => c.end()); channels.clear(); },
    close: () => new Promise<void>((resolve) => { clients.forEach((c) => c.end()); server.close(() => resolve()); }),
  };
}

/** A free, unused port (for "connection refused" tests) */
export function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => { const p = (s.address() as { port: number }).port; s.close(() => resolve(p)); });
  });
}
