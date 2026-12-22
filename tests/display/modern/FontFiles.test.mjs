import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { expect, it } from 'vitest';

const folder = new URL('../../../src/assets/fonts/', import.meta.url);

it('the font files are in the repository, with their licence', () => {
  expect(readFileSync(new URL('Inter-LICENSE.txt', folder), 'utf8')).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/i);
  const source = readFileSync(new URL('../../../src/display/modern/Text.ts', import.meta.url), 'utf8');
  const files = [...source.matchAll(/fonts\/([\w-]+\.woff2)/g)].map(m => m[1]);
  expect(files).toHaveLength(2);
  for (const file of files) expect(existsSync(new URL(file, folder)), file).toBe(true);
});

it('the built page brings the licence too', async () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const { output } = await build({ root, logLevel: 'silent', build: { write: false } });
  const names = output.map(file => file.fileName);
  expect(names.filter(name => name.endsWith('.woff2'))).toHaveLength(2);
  const licence = output.find(file => file.fileName === 'assets/Inter-LICENSE.txt');
  expect(new TextDecoder().decode(licence?.source)).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/i);
});
