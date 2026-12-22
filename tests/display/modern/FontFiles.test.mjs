import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const folder = new URL('../../../src/assets/fonts/', import.meta.url);

it('the font files are in the repository, with their licence', () => {
  expect(readFileSync(new URL('Inter-LICENSE.txt', folder), 'utf8')).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/i);
  const source = readFileSync(new URL('../../../src/display/modern/Text.ts', import.meta.url), 'utf8');
  const files = [...source.matchAll(/fonts\/([\w-]+\.woff2)/g)].map(m => m[1]);
  expect(files).toHaveLength(2);
  for (const file of files) expect(existsSync(new URL(file, folder)), file).toBe(true);
});
