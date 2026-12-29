// Bundles the server with its dependencies into a single file (dist/server.mjs).
import { build } from 'esbuild';

// ssh2 is CommonJS and expects require, __dirname and __filename; in the ES module bundle they are provided here.
const banner = [
  "import { createRequire as __createRequire } from 'node:module';",
  "import { fileURLToPath as __fileURLToPath } from 'node:url';",
  "import { dirname as __dirnameOf } from 'node:path';",
  'const require = __createRequire(import.meta.url);',
  'const __filename = __fileURLToPath(import.meta.url);',
  'const __dirname = __dirnameOf(__filename);',
].join('\n');

await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile: 'dist/server.mjs',
  banner: { js: banner },
  // optional native acceleration for ssh2, there if npm found a compiler: not needed, ssh2 falls back to plain JavaScript
  external: ['cpu-features', '*.node'],
  logLevel: 'info',
});
