import { defineConfig } from 'vitest/config';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

// Windows 沙箱下系统临时目录可能拒绝写入，统一改为工作区内的临时目录
const localTmp = resolve('.vitest-tmp');
mkdirSync(localTmp, { recursive: true });
process.env.TMPDIR = localTmp;
process.env.TEMP = localTmp;
process.env.TMP = localTmp;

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
