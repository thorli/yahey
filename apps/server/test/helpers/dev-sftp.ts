// Only for manual experiments: SFTP server with the demo files of the tests under /opt/homepage/config.
// Usage: npx tsx test/helpers/dev-sftp.ts   (accepts any key, never use in production)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startSftpServer } from './sftp-server';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hpe-dev-sftp-'));
const dest = path.join(root, 'opt', 'homepage', 'config');
fs.mkdirSync(dest, { recursive: true });
const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../packages/core/test/fixtures');
for (const f of fs.readdirSync(fixtures)) fs.copyFileSync(path.join(fixtures, f), path.join(dest, f));
fs.mkdirSync(path.join(root, 'opt', 'andere'), { recursive: true });
const srv = await startSftpServer({ root, authorizedKey: '*' });
console.log(JSON.stringify({ port: srv.port, hostKey: srv.hostKey, root }));
process.on('SIGTERM', () => srv.close().then(() => process.exit(0)));
