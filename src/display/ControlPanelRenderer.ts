/**
 * Control Panel Display — 2 rows × 20 custom-charset characters.
 *
 * Asm reference: UPDPANEL subroutine, asm lines ~4900-5050.
 *
 * Row 1: V:00 K:00 E:9999 T:0   (velocity, kills, energy, tracking)
 * Row 2:  θ:-00 φ:-00 R:-000    (theta, phi, range)
 *
 * Characters use the custom charset (31 chars × 8 bytes).
 * Color is determined by bits 6-7 of each panel entry:
 *   00 = PF0, 01 = PF1, 10 = PF2, 11 = PF3
 */

import { CCS, CHARSET, CCS_COL1, CCS_COL2 } from '../data/CharacterSet';
import { PANELTXTTAB } from '../data/PanelLayout';
import { PFCOLORTAB } from '../data/ColorTables';
import { atariColorToRGB } from './AtariPalette';
import { GameState } from '../core/GameState';
import { readInstruments, twoDigits } from './Instruments';

const SYMBOLS: Readonly<Record<string, number>> = {
  ' ': CCS.SPC, '+': CCS.PLUS, '-': CCS.MINUS, '∞': CCS.INFINITY,
};

/** Codes of the custom character set for digits and symbols */
function charCodes(text: string): number[] {
  return Array.from(text, char => SYMBOLS[char] ?? Number(char));
}

export class ControlPanelRenderer {
  /** Panel text buffer — 40 entries (2 rows × 20 chars) */
  panelBuf: number[];

  constructor() {
    this.panelBuf = [...PANELTXTTAB];
  }

  /** Reset panel to initial layout */
  reset(): void {
    this.panelBuf = [...PANELTXTTAB];
  }

  /**
   * Update panel buffer from current game state.
   *
   * Panel layout (indices):
   * Row 1: V:dd K:dd E:dddd T:d  (d = digit)
   *   [0]V [1]: [2-3]vel [4]  [5]K [6]: [7-8]kills [9]  [10]E [11]: [12-15]energy [16]  [17]T [18]: [19]track
   * Row 2:  θ:±dd φ:±dd R:±ddd
   *   [20]  [21]θ [22]: [23]± [24-25]θ° [26]  [27]φ [28]: [29]± [30-31]φ° [32]  [33]R [34]: [35]± [36-38]range [39]
   */
  updateFromState(state: GameState): void {
    const buf = this.panelBuf;
    const { theta, phi, range, target } = readInstruments(state);
    const write = (index: number, text: string) => buf.splice(index, text.length, ...charCodes(text));

    // --- Velocity (2 digits) ---
    write(2, twoDigits(state.velocityLo));

    // --- Kill count (2 digits, COL1) ---
    const kills = Math.min(state.killCount, 99);
    buf[7] = CCS_COL1 | (Math.floor(kills / 10));
    buf[8] = CCS_COL1 | (kills % 10);

    // --- Energy (4 BCD digits, COL2) ---
    buf[12] = CCS_COL2 | ((state.energyHi >> 4) & 0xF);
    buf[13] = CCS_COL2 | (state.energyHi & 0xF);
    buf[14] = CCS_COL2 | ((state.energyLo >> 4) & 0xF);
    buf[15] = CCS_COL2 | (state.energyLo & 0xF);

    // --- Tracking target (1 digit) ---
    // The letter tells whether the tracking computer is on (asm lines 7251-7257; the
    // comments there say the opposite of what the code does)
    buf[17] = state.isTrackCompOn ? CCS.C : CCS.T;
    write(19, target);

    // --- Theta, phi and range ---
    write(23, theta);
    write(29, phi);
    write(35, range);
  }

  /**
   * Render the control panel into an ImageData buffer.
   * Panel is 2 rows × 20 chars, each char 8×8 pixels = 160×16 total.
   *
   * @param imageData Target image buffer
   * @param yOffset Y offset in the image where the panel starts
   * @param background Atari color
   */
  renderToImageData(imageData: ImageData, yOffset: number, background = PFCOLORTAB[9]): void {
    const data = imageData.data;
    const imgWidth = imageData.width;

    // DLI color registers for panel area (PFCOLORTAB indices 5-9)
    const fgColors: [number, number, number][] = [
      atariColorToRGB(PFCOLORTAB[5]),  // PF0
      atariColorToRGB(PFCOLORTAB[6]),  // PF1
      atariColorToRGB(PFCOLORTAB[7]),  // PF2
      atariColorToRGB(PFCOLORTAB[8]),  // PF3
    ];
    const bgColor = atariColorToRGB(background);

    for (let charRow = 0; charRow < 2; charRow++) {
      for (let charCol = 0; charCol < 20; charCol++) {
        const entry = this.panelBuf[charRow * 20 + charCol];

        // Extract color modifier (bits 6-7) and character index (bits 0-5)
        const colorMod = (entry >> 6) & 3;
        const charIdx = entry & 0x3F;

        const charBitmap = CHARSET[charIdx];
        if (!charBitmap) continue;

        const [fgR, fgG, fgB] = fgColors[colorMod];

        // Draw 8×8 character
        for (let line = 0; line < 8; line++) {
          const byte = charBitmap[line];
          for (let bit = 0; bit < 8; bit++) {
            const pixCol = charCol * 8 + bit;
            const pixRow = yOffset + charRow * 8 + line;

            if (pixCol >= imgWidth || pixRow >= imageData.height) continue;

            const canvasIdx = (pixRow * imgWidth + pixCol) * 4;

            if (byte & (0x80 >> bit)) {
              data[canvasIdx] = fgR;
              data[canvasIdx + 1] = fgG;
              data[canvasIdx + 2] = fgB;
            } else {
              data[canvasIdx] = bgColor[0];
              data[canvasIdx + 1] = bgColor[1];
              data[canvasIdx + 2] = bgColor[2];
            }
            data[canvasIdx + 3] = 255;
          }
        }
      }
    }
  }
}
