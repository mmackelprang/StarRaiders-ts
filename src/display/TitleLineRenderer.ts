/**
 * Title line renderer — displays game messages in the top 16 scan lines.
 *
 * Asm reference: UPDTITLE subroutine.
 *
 * The title uses ANTIC mode 7 (GR2): 20 characters per line,
 * each character 8 pixels wide × 16 scan lines tall (double-height).
 * The ROM character set provides uppercase letters, digits, and punctuation.
 *
 * Colors come from the DLI color registers (PFCOLORTAB indices 5-9).
 */

import { romCharBitmap } from '../data/RomCharset';
import { PFCOLORTAB } from '../data/ColorTables';
import { atariColorToRGB } from './AtariPalette';
import { TITLE_PHRASES } from '../data/PhraseTable';
import { PF_WIDTH, TITLE_HEIGHT } from '../constants';
import { GameState } from '../core/GameState';

/** What the title bar says now, '' for nothing */
export function titleText(state: GameState): string {
  return state.isPaused ? 'PAUSED' : TITLE_PHRASES[state.titlePhrase] ?? '';
}

/** Center text: 20 char slots, 8px each = 160px */
export const TITLE_SLOTS = 20;

/** First slot of a centred title text */
function titleStartSlot(text: string): number {
  return Math.floor((TITLE_SLOTS - text.length) / 2);
}

/** Slot after the last character of a centred title text */
export function titleEndSlot(text: string): number {
  const shown = text.slice(0, TITLE_SLOTS);
  return titleStartSlot(shown) + shown.length;
}

export class TitleLineRenderer {
  /**
   * Render the title line into an ImageData buffer.
   *
   * @param text Text to show, '' for none
   * @param imageData Target image buffer
   * @param yOffset Y offset in the image where the title starts (usually 0)
   * @param background Atari color
   */
  renderToImageData(text: string, imageData: ImageData, yOffset: number, background = PFCOLORTAB[9]): void {
    const data = imageData.data;
    const imgWidth = imageData.width;

    // DLI colors for title area
    const fgColor = atariColorToRGB(PFCOLORTAB[7]); // PF2 for title text
    const bgColor = atariColorToRGB(background);

    // Fill title area with background
    for (let row = 0; row < TITLE_HEIGHT; row++) {
      for (let col = 0; col < PF_WIDTH; col++) {
        const idx = ((yOffset + row) * imgWidth + col) * 4;
        data[idx] = bgColor[0];
        data[idx + 1] = bgColor[1];
        data[idx + 2] = bgColor[2];
        data[idx + 3] = 255;
      }
    }

    const displayText = text.slice(0, TITLE_SLOTS);
    const startCol = titleStartSlot(displayText);

    // Render each character in double-height (GR2 mode)
    for (let i = 0; i < displayText.length; i++) {
      const charCode = displayText.charCodeAt(i);
      const bitmap = romCharBitmap(charCode);
      const charX = (startCol + i) * 8;

      for (let fontRow = 0; fontRow < 8; fontRow++) {
        const byte = bitmap[fontRow];

        // Double-height: each font row is drawn twice
        for (let dbl = 0; dbl < 2; dbl++) {
          const scanRow = yOffset + fontRow * 2 + dbl;
          if (scanRow >= yOffset + TITLE_HEIGHT) break;

          for (let bit = 0; bit < 8; bit++) {
            const pixCol = charX + bit;
            if (pixCol < 0 || pixCol >= PF_WIDTH) continue;

            const canvasIdx = (scanRow * imgWidth + pixCol) * 4;

            if (byte & (0x80 >> bit)) {
              data[canvasIdx] = fgColor[0];
              data[canvasIdx + 1] = fgColor[1];
              data[canvasIdx + 2] = fgColor[2];
            }
            // Background already filled above
          }
        }
      }
    }
  }
}
