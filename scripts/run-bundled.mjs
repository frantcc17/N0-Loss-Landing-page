// Runs a TypeScript entry of the monorepo after bundling it with esbuild, so imports ending in
// "?raw" (the SQL migrations) work as in the production bundle. Usage:
//   node scripts/run-bundled.mjs apps/keeper/src/testnet-cycle.ts [args...]
import { build } from 'esbuild';
import { rmSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [entry, ...args] = process.argv.slice(2);
if (!entry) {
  console.error('Usage: node scripts/run-bundled.mjs <entry.ts> [args...]');
  process.exit(2);
}

const rawPlugin = {
  name: 'raw',
  setup(b) {
    b.onResolve({ filter: /\?raw$/ }, a => ({ path: join(a.resolveDir, a.path.replace(/\?raw$/, '')), namespace: 'raw' }));
    b.onLoad({ filter: /.*/, namespace: 'raw' }, async a => ({ contents: await readFile(a.path, 'utf8'), loader: 'text' }));
  },
};

const absolute = resolve(entry);
// Next to the entry's package (git-ignored), so its external dependencies resolve as usual.
const dir = resolve(absolute, '..', '..', '.run');
await mkdir(dir, { recursive: true });
const outfile = join(dir, `entry-${String(process.pid)}.cjs`);
try {
  await build({
    entryPoints: [absolute],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    plugins: [rawPlugin],
    // PGlite loads its WebAssembly files from its own folder, so it stays outside the bundle.
    external: ['@electric-sql/pglite'],
    // Keep import.meta.url / dirname meaningful for the entry's own paths.
    define: { 'import.meta.url': JSON.stringify(pathToFileURL(absolute).href), 'import.meta.dirname': JSON.stringify(resolve(absolute, '..')) },
    logLevel: 'warning',
    nodePaths: [resolve('node_modules'), resolve(absolute, '..', '..', 'node_modules')],
  });
  // Entries with a CLI guard check this to know they were the one launched.
  process.env.N0LOSS_RUN_ENTRY = absolute;
  process.argv = [process.argv[0] ?? 'node', outfile, ...args];
  await import(pathToFileURL(outfile).href);
} finally {
  // The entry runs asynchronously; remove the temporary bundle when the process ends (exit handlers must be synchronous).
  process.on('exit', () => { rmSync(outfile, { force: true }); });
}
