import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

const root = fileURLToPath(new URL('../../', import.meta.url));
/** Shorter names and sizes in the output change nothing here, and take most of the time */
const quick = { write: false, minify: false, reportCompressedSize: false };
const codeOf = output => output.map(file => (file.type === 'chunk' ? file.code : '')).join('\n');

/** The whole page, once for all tests. It takes some seconds on a busy computer */
let page;
beforeAll(async () => {
  vi.stubEnv('NODE_ENV', 'production');
  ({ output: page } = await build({ root, logLevel: 'silent', build: quick }));
  vi.unstubAllEnvs();
}, 60_000);
afterEach(() => { vi.unstubAllEnvs(); });

it('the built page has the game, but no UAT hook', () => {
  expect(codeOf(page)).toContain('PRESS SPACE TO START');
  expect(codeOf(page)).not.toContain('__uat');
});

it('the built page brings the font and its licence', () => {
  expect(page.filter(file => file.fileName.endsWith('.woff2'))).toHaveLength(2);
  const licence = page.find(file => file.fileName === 'assets/Inter-LICENSE.txt');
  expect(new TextDecoder().decode(licence?.source)).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/i);
});

it.each(['production', 'development'])('main.ts does not install the hook in a build with NODE_ENV=%s', async env => {
  vi.stubEnv('NODE_ENV', env);
  const onlyMain = { name: 'only-main', enforce: 'pre', resolveId: (id, importer) => (importer ? { id, external: true } : null) };
  const input = `${root}src/main.ts`;
  const { output } = await build({
    root, logLevel: 'silent', plugins: [onlyMain], build: { ...quick, modulePreload: false, rollupOptions: { input } },
  });
  expect(codeOf(output)).toContain('function startGame');
  expect(codeOf(output)).not.toMatch(/installUatHook\(/);
});
