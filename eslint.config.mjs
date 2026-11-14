// ESLint flat config for the TypeScript workspace packages.
// The legacy landing code (frontend/, apps/api/, scripts/) is plain JS and is
// not linted yet; apps/api moves to strict TypeScript in phase 2 (SPEC.md).
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/.run/**',
      'frontend/**',
      'content/**',
      'emblems/**',
      'apps/api/*.js',
      'api/**',
      'scripts/**',
      'contracts/**',
      'eslint.config.mjs',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ['packages/**/*.ts', 'apps/**/*.ts'],
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
);
