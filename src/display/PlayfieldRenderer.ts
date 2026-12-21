/**
 * PLAYFIELD renderer — draws stars, explosion fragments as single pixels
 * into the 160×96 2bpp playfield area. Each row is two scan lines tall.
 */

import { GameState } from '../core/GameState';
import { PFCOLORTAB, FOURCOLORPIXEL, PIXELMASKTAB } from '../data/ColorTables';
import { atariColorToRGB } from './AtariPalette';
import { PF_WIDTH, PF_HEIGHT, PF_LINES, LINES_PER_ROW } from '../constants';
import { ViewMode } from '../types';
import { viewRangeHi } from '../game/Combat';

export class PlayfieldRenderer {
  /** 160×96 pixel buffer (each entry = Atari color register value) */
  private pixels: Uint8Array;
  /** Background color RGB */
  private bgColor: [number, number, number] = [0, 0, 0];
  /** Playfield color registers (PF0-PF3 as RGB) */
  private pfColors: [number, number, number][] = [];

  constructor() {
    this.pixels = new Uint8Array(PF_WIDTH * PF_HEIGHT);
    this.updateColors(false);
  }

  /** Update color registers (normal or DLI mode) */
  updateColors(isDLI: boolean): void {
    const offset = isDLI ? 5 : 0;
    this.pfColors = [
      atariColorToRGB(PFCOLORTAB[offset + 0]), // PF0
      atariColorToRGB(PFCOLORTAB[offset + 1]), // PF1
      atariColorToRGB(PFCOLORTAB[offset + 2]), // PF2
      atariColorToRGB(PFCOLORTAB[offset + 3]), // PF3
    ];
    this.bgColor = atariColorToRGB(PFCOLORTAB[offset + 4]);
  }

  /** Colors that change with the state of the game, as Atari colors */
  setSignalColors(background: number, bright: number): void {
    this.bgColor = atariColorToRGB(background);
    this.pfColors[2] = atariColorToRGB(bright);
  }

  /** Clear the playfield to background color */
  clear(): void {
    this.pixels.fill(0);
  }

  /** Draw a single PLAYFIELD star/fragment at the given pixel position */
  drawPixel(col: number, row: number, brightnessIndex: number): void {
    if (col < 0 || col >= PF_WIDTH || row < 0 || row >= PF_HEIGHT) return;

    // Brightness determines which color register (COLOR1, COLOR2, COLOR3)
    // Use FOURCOLORPIXEL table to pick the color pattern byte
    const patternIndex = Math.min(brightnessIndex, 31);
    const pattern = FOURCOLORPIXEL[patternIndex];

    // Extract the 2-bit color for this pixel column within the byte
    const pixelInByte = col & 3;
    const mask = PIXELMASKTAB[pixelInByte];
    const shift = (3 - pixelInByte) * 2;
    const colorBits = (pattern & mask) >> shift;

    // colorBits: 00=BGR, 01=PF0, 10=PF1, 11=PF2
    // Store as 1-based color index (0 = background)
    this.pixels[row * PF_WIDTH + col] = colorBits;
  }

  /** Render the playfield to an ImageData buffer */
  renderToImageData(imageData: ImageData, yOffset: number): void {
    const data = imageData.data;

    for (let line = 0; line < PF_LINES; line++) {
      const row = Math.floor(line / LINES_PER_ROW);
      for (let col = 0; col < PF_WIDTH; col++) {
        const pfIdx = row * PF_WIDTH + col;
        const colorIdx = this.pixels[pfIdx];
        const canvasIdx = ((line + yOffset) * imageData.width + col) * 4;

        let r: number, g: number, b: number;
        if (colorIdx === 0) {
          [r, g, b] = this.bgColor;
        } else {
          [r, g, b] = this.pfColors[colorIdx - 1] ?? this.bgColor;
        }

        data[canvasIdx] = r;
        data[canvasIdx + 1] = g;
        data[canvasIdx + 2] = b;
        data[canvasIdx + 3] = 255;
      }
    }
  }

  /**
   * Draw all PLAYFIELD space objects (stars and fragments).
   */
  drawStars(state: GameState): void {
    if (state.viewMode === ViewMode.GalacticChart ||
        state.viewMode === ViewMode.LongRangeScan) {
      return;
    }

    // Draw star objects (indices 5..maxSpaceObjIndex)
    for (let i = 5; i <= state.maxSpaceObjIndex; i++) {
      const col = state.pixelColumn[i];
      const row = state.pixelRow[i];
      if (col < 0 || row < 0) continue;

      // Brightness based on z-distance (closer = brighter)
      // Range index 0..15 picks the color, count8 makes it flicker (asm lines 3803-3811)
      const range = Math.min(viewRangeHi(state, i), 15);
      const brightness = ((range << 1) & 0x1C) | state.count8;

      this.drawPixel(col, row, brightness);
    }
  }
}
