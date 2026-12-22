import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig(({ command }) => ({
  define: {
    // Only the dev server has the UAT hook. NODE_ENV=development must not put it into a build
    __UAT_HOOK__: JSON.stringify(command === 'serve'),
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 3000,
  },
}));
