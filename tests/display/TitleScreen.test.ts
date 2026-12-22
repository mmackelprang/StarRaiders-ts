import { expect, it } from 'vitest';
import { PF_WIDTH, SCREEN_HEIGHT } from '../../src/constants';
import { drawRomText } from '../../src/display/RomText';
import { renderTitleScreen } from '../../src/display/TitleScreen';

const picture = () => ({ data: new Uint8ClampedArray(PF_WIDTH * SCREEN_HEIGHT * 4), width: PF_WIDTH, height: SCREEN_HEIGHT }) as unknown as ImageData;

/** Pixels of some rows that differ from the background */
function shape(image: ImageData, top: number, rows: number): string {
  let out = '';
  for (let i = top * PF_WIDTH; i < (top + rows) * PF_WIDTH; i++) {
    out += [0, 1, 2].some(c => image.data[i * 4 + c] !== image.data[c]) ? '#' : '.';
  }
  return out;
}

it('names the author of the port below its line, in classic graphics', () => {
  const title = picture();
  renderTitleScreen(title, { level: 0, step: 0, graphics: 'classic' });
  const expected = picture();
  drawRomText('TYPESCRIPT PORT', expected, 56, [255, 255, 255]);
  drawRomText('MARK MACKELPRANG', expected, 68, [255, 255, 255]);
  expect(shape(title, 56, 32)).toBe(shape(expected, 56, 32));
});
