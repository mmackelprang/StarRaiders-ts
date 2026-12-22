import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllEnvs(); });

/** Shorter names and sizes in the output change nothing here, and take most of the time */
const root = fileURLToPath(new URL('../../', import.meta.url));
const quick = { write: false, minify: false, reportCompressedSize: false };

it.each(['production', 'development'])('a build with NODE_ENV=%s has the game and its font with the licence, but no UAT hook', async env => {
  vi.stubEnv('NODE_ENV', env);
  const { output } = await build({ root, logLevel: 'silent', build: quick });
  const code = output.map(file => (file.type === 'chunk' ? file.code : '')).join('\n');
  expect(code).toContain('PRESS SPACE TO START');
  expect(code).not.toContain('__uat');

  expect(output.filter(file => file.fileName.endsWith('.woff2'))).toHaveLength(2);
  const licence = output.find(file => file.fileName === 'assets/Inter-LICENSE.txt');
  expect(new TextDecoder().decode(licence?.source)).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/i);
});
