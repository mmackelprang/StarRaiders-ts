/**
 * Text in the ROM character set, for the title and end screens.
 */

import { romCharBitmap } from '../data/RomCharset';

const CHAR_WIDTH = 8;

/** Render a line of ROM text centered on the canvas ImageData */
export function drawRomText(
  text: string,
  imageData: ImageData,
  row: number,
  color: [number, number, number],
  doubleHeight = false,
): void {
  const maxChars = Math.floor(imageData.width / CHAR_WIDTH);
  const startCol = Math.floor((maxChars - text.length) / 2);
  drawRomTextAt(text, imageData, startCol * CHAR_WIDTH, row, color, doubleHeight);
}

/** Render a line of ROM text that starts at a pixel column */
export function drawRomTextAt(
  text: string,
  imageData: ImageData,
  left: number,
  row: number,
  color: [number, number, number],
  doubleHeight = false,
): void {
  const data = imageData.data;
  const imgWidth = imageData.width;

  for (let i = 0; i < text.length; i++) {
    const asciiCode = text.charCodeAt(i);
    const bitmap = romCharBitmap(asciiCode);
    const charX = left + i * CHAR_WIDTH;

    const vScale = doubleHeight ? 2 : 1;
    for (let fontRow = 0; fontRow < 8; fontRow++) {
      const byte = bitmap[fontRow];
      for (let dbl = 0; dbl < vScale; dbl++) {
        const scanRow = row + fontRow * vScale + dbl;
        if (scanRow < 0 || scanRow >= imageData.height) continue;
        for (let bit = 0; bit < 8; bit++) {
          const pixCol = charX + bit;
          if (pixCol < 0 || pixCol >= imgWidth) continue;
          if (byte & (0x80 >> bit)) {
            const idx = (scanRow * imgWidth + pixCol) * 4;
            data[idx] = color[0];
            data[idx + 1] = color[1];
            data[idx + 2] = color[2];
            data[idx + 3] = 255;
          }
        }
      }
    }
  }
}
