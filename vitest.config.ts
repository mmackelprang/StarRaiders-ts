import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  define: { __UAT_HOOK__: 'false' }, // As in a build, see vite.config.ts
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  test: {
    // Not 'forks', the default: it hands modules to its processes in files, and overwrites one while another process
    // reads it. On Windows about 1 run in 35 then failed with "seedRandom is not a function" in some test files
    pool: 'threads',
    include: ['tests/**/*.test.{ts,mjs}'],
  },
});
