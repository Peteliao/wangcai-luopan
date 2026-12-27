import { defineConfig } from 'vitest/config';

export default defineConfig({
  cacheDir: '.vitest-cache',
  test: {
    include: [
      'packages/*/test/**/*.test.ts',
      'test/**/*.test.ts',
      'apps/web/test/**/*.test.ts',
    ],
    environment: 'node',
    pool: 'forks',
    globals: false,
  },
});
