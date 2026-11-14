import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Published at /reto inside the landing's static output (frontend/) while /demo keeps the
// current page; it replaces /demo when the demo opens (phase 4).
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: '/reto/',
  build: {
    outDir: fileURLToPath(new URL('../../frontend/reto', import.meta.url)),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        admin: fileURLToPath(new URL('./admin.html', import.meta.url)),
        verificar: fileURLToPath(new URL('./verificar.html', import.meta.url)),
      },
    },
  },
  server: {
    // Local development: the landing API (node apps/api/server.js) on port 3000.
    proxy: { '/api': { target: 'http://localhost:3000', rewrite: path => path.replace(/^\/api/, '') } },
  },
  test: {
    environment: 'jsdom',
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
