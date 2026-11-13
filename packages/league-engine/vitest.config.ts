import { defineConfig } from 'vitest/config';

// Phase 1 acceptance (SPEC.md): 90% coverage or more for the league engine.
export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/index.ts'], // re-exports only
      reporter: ['text-summary', 'text'],
      thresholds: { lines: 90, statements: 90, functions: 90, branches: 90 },
    },
  },
});
