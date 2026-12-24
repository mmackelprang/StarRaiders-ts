import { defineConfig } from 'vite';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const LICENCE = 'src/assets/fonts/Inter-LICENSE.txt';

export default defineConfig(({ command }) => ({
  // Relative paths, so the build works in a subfolder such as GitHub Pages' /StarRaiders-ts/
  base: './',
  plugins: [{
    name: 'font-licence',
    // The font may only be passed on together with its licence
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'assets/Inter-LICENSE.txt', source: readFileSync(resolve(__dirname, LICENCE)) });
    },
  }],
  define: {
    // Only the dev server has the UAT hook. NODE_ENV=development must not put it into a build
    __UAT_HOOK__: JSON.stringify(command === 'serve'),
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  build: {
    // The game, and the player guide beside it (src/guide)
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        guide: resolve(__dirname, 'guide.html'),
      },
    },
  },
  server: {
    port: 3000,
  },
}));
