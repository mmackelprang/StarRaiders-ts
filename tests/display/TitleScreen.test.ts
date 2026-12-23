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

it('ends with the credit for the original, then the port and its author, in classic graphics', () => {
  const title = picture();
  renderTitleScreen(title, { level: 0, step: 0, graphics: 'classic', godMode: false });
  const expected = picture();
  const lines = ['ORIGINAL: D.NEUBAUER', 'ATARI 1979', 'TYPESCRIPT PORT', 'MARK MACKELPRANG'];
  lines.forEach((line, i) => drawRomText(line, expected, [164, 176, 194, 206][i], [255, 255, 255]));
  expect(shape(title, 150, SCREEN_HEIGHT - 150)).toBe(shape(expected, 150, SCREEN_HEIGHT - 150));
});
