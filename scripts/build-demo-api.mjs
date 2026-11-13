// Bundles the demo (apps/keeper/src/production.ts with the API module and the league
// engine) into apps/api/dist/demo.cjs, which the landing's Express app mounts.
// express and pg stay external so the bundle shares the landing's instances.
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Imports ending in "?raw" (SQL migrations) are embedded as text. */
const rawPlugin = {
  name: 'raw',
  setup(b) {
    b.onResolve({ filter: /\?raw$/ }, args => ({ path: join(args.resolveDir, args.path.replace(/\?raw$/, '')), namespace: 'raw' }));
    b.onLoad({ filter: /.*/, namespace: 'raw' }, async args => ({ contents: await readFile(args.path, 'utf8'), loader: 'text' }));
  },
};

await build({
  entryPoints: [join(root, 'apps/keeper/src/production.ts')],
  outfile: join(root, 'apps/api/dist/demo.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['express', 'pg'],
  plugins: [rawPlugin],
  legalComments: 'none',
  logLevel: 'info',
});
