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
    include: ['tests/**/*.test.{ts,mjs}'],
  },
});
