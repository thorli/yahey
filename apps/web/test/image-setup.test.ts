import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { linesFor, ownerCommand, proxyCompose, volumeLines, withoutCreated } from '../src/image-setup';

const dirs = { icons: '/opt/homepage/icons', images: '/opt/homepage/images' };

it('volume lines for both programs, only for folders that are set', () => {
  expect(volumeLines(dirs, 'homepage')).toBe('- /opt/homepage/icons:/app/public/icons\n- /opt/homepage/images:/app/public/images');
  expect(volumeLines(dirs, 'yahey')).toBe('- /opt/homepage/icons:/icons\n- /opt/homepage/images:/images');
  expect(volumeLines({ ...dirs, images: '' }, 'homepage')).toBe('- /opt/homepage/icons:/app/public/icons');
  expect(volumeLines({ icons: '', images: '' }, 'yahey')).toBe('');
});

it('the command survives spaces and quotes in a path', () => {
  expect(ownerCommand('pi', dirs)).toBe("sudo mkdir -p '/opt/homepage/icons' '/opt/homepage/images' && sudo chown 'pi' '/opt/homepage/icons' '/opt/homepage/images'");
  expect(ownerCommand('pi', { icons: "/a b/it's", images: '' })).toBe("sudo mkdir -p '/a b/it'\\''s' && sudo chown 'pi' '/a b/it'\\''s'");
});

it('folders created for another machine or config folder are dropped, own entries stay', () => {
  expect(withoutCreated(dirs, dirs)).toEqual({ icons: '', images: '' });
  expect(withoutCreated({ icons: '/srv/icons', images: dirs.images }, dirs)).toEqual({ icons: '/srv/icons', images: '' });
});

it('no lines for a mounted folder the user keeps elsewhere: they would replace a working mount', () => {
  const found = { icons: '/icons', images: '' };
  expect(linesFor(dirs, { icons: '', images: '' }, found)).toEqual(dirs);
  expect(linesFor(dirs, { icons: '/icons', images: '' }, found)).toEqual(dirs);
  expect(linesFor(dirs, { icons: '/config/icons', images: '' }, found)).toEqual({ icons: '', images: dirs.images });
});

it('the Docker proxy is the same as in both README examples', () => {
  const readme = fs.readFileSync(fileURLToPath(new URL('../../../README.md', import.meta.url)), 'utf8').replace(/\r/g, '');
  const plain = (s: string) => s.split('\n').map((l) => l.replace(/\s+#.*$/, '')).join('\n').trim();
  const [address, block] = proxyCompose('homepage').split('\n\n');
  const inReadme = [...readme.matchAll(/^  docker-proxy:[^\n]*\n    image: wollomatic[\s\S]*?(?=\n```)/gm)].map((m) => plain(m[0]));
  expect(inReadme).toEqual([plain(block), plain(block)]);
  expect(readme.split(address.split('\n').at(-1)!.trim())).toHaveLength(3);
  expect(proxyCompose('dash')).toContain('SP_ALLOW_POST: "/containers/dash/restart"');
});
