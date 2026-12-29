// Writes apps/web/dist/licenses.txt: the licence of YAHEY! and those of all packages and fonts that end up in the bundles.
// Runs as part of "npm run build". Takes every package that is not only for development, so a few more than are really bundled.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8').replace(/\r\n/g, '\n').trim();
const { packages } = JSON.parse(read('package-lock.json'));

const parts = [`YAHEY! (GPL-3.0-only)\nhttps://github.com/thorli/yahey\n\n${read('LICENSE')}`];
for (const [dir, entry] of Object.entries(packages)) {
  if (!dir.startsWith('node_modules/') || entry.dev || entry.link) continue;
  if (!fs.existsSync(path.join(root, dir))) {
    if (entry.optional) continue; // not installed, so not bundled either
    throw new Error(`${dir} is not installed, run "npm ci" first`);
  }
  const pkg = JSON.parse(read(dir, 'package.json'));
  const files = fs.readdirSync(path.join(root, dir)).filter((f) => /^(licen[sc]e|copying|notice)/i.test(f));
  if (!files.length && !pkg.license) throw new Error(`${dir} names no licence`);
  const author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name;
  // A few packages come without a licence file: then what they declare
  const text = files.length ? files.map((f) => read(dir, f)).join('\n\n') : `Licence: ${pkg.license}${author ? `\nAuthor: ${author}` : ''}`;
  parts.push(`${pkg.name} ${pkg.version}${typeof pkg.license === 'string' ? ` (${pkg.license})` : ''}\n\n${text}`);
}
fs.writeFileSync(path.join(root, 'apps/web/dist/licenses.txt'), `${parts.join(`\n\n${'='.repeat(78)}\n\n`)}\n`);
console.log(`licenses.txt: ${parts.length} entries`);
