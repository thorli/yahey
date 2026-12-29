import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';

const script = path.join(import.meta.dirname, '../../../docker-entrypoint.sh');
let dir = '';
afterEach(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

/** Runs the start script as "root" with a chown that only notes what it was asked for; the folders below data are the names given */
function start(names: string[]) {
  dir = fs.mkdtempSync(path.join(tmpdir(), 'hpe-entry-'));
  const data = path.join(dir, 'data'), bin = path.join(dir, 'bin'), log = path.join(dir, 'log');
  fs.mkdirSync(data); fs.mkdirSync(bin); fs.writeFileSync(log, '');
  for (const n of names) { fs.mkdirSync(path.dirname(path.join(data, n)), { recursive: true }); fs.writeFileSync(path.join(data, n), ''); }
  for (const [cmd, body] of [['id', 'echo 0'], ['chown', 'echo "$*" >> "$LOG"'], ['su-exec', 'exit 0']]) fs.writeFileSync(path.join(bin, cmd), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  execFileSync('sh', [script, 'true'], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, LOG: log, HPE_DATA_DIR: data, PUID: '7', PGID: '8' } });
  return fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => l.replaceAll(data, 'DATA'));
}

it.skipIf(process.platform === 'win32')('hands over the data folder and what YAHEY! wrote there, never the rest of a parent folder', () => {
  expect(start([])).toEqual(['7:8 DATA']);
  expect(start(['postgres/pgdata'])).toEqual(['7:8 DATA']);
  /* the second start: YAHEY!'s own files are there now */
  const calls = start(['auth.json', 'settings.json', 'keys/id_ed25519', 'backups/20260101-000000-000/meta.json', 'backups/dump.sql', 'postgres/pgdata']);
  expect(calls).toContain('-R 7:8 DATA/auth.json');
  expect(calls).toContain('-R 7:8 DATA/keys/id_ed25519');
  expect(calls).toContain('-R 7:8 DATA/backups/20260101-000000-000');
  expect(calls.filter((c) => /postgres|dump|-R 7:8 DATA$|-R 7:8 DATA\/backups$/.test(c))).toEqual([]);
});

it.skipIf(process.platform === 'win32')('hands over every file the server keeps in the data folder', () => {
  const src = path.join(import.meta.dirname, '../src');
  const code = fs.readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts')).map((f) => fs.readFileSync(path.join(src, f), 'utf8')).join('\n');
  const files = [...new Set([...code.matchAll(/'([a-z]+\.json)'/g)].map((m) => m[1]))].filter((f) => f !== 'meta.json'); // that one is inside a backup
  expect(files).toContain('templates.json');
  const calls = start(files);
  for (const f of files) expect(calls).toContain(`-R 7:8 DATA/${f}`);
});
