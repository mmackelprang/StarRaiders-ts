/**
 * Long Range Scan (LRS) renderer — z-x plane map of nearby space.
 *
 * Asm reference: Lines 3562-3590 (main loop), DRAWLINES at lines 4172-4218.
 *
 * The LRS shows a top-down view of the z-x plane:
 * - Positive z → below center, negative z → above center
 * - Positive x → right of center, negative x → left of center
 * - Each object is plotted as a single pixel at its mapped position
 * - Our starship is drawn as a small shape at the center
 *
 * Coordinates are mapped through the MAPTO80 table (0..255 → 0..80 pixels).
 */

import { GameState } from '../core/GameState';
import { MAPTO80 } from '../data/MapTo80';
import {
  PF_WIDTH, PF_HEIGHT, PF_CENTER_X, PF_CENTER_Y,
  NUM_PLAYER_OBJECTS, POS_SIGN_POS,
} from '../constants';
import { ViewMode } from '../types';

export class LongRangeScanRenderer {
  /**
   * Render the LRS view into the playfield pixel buffer.
   * Called instead of normal star rendering when in LRS mode.
   *
   * @param state Game state
   * @param imageData Target image buffer
   * @param pfYOffset Y offset of playfield area in the image
   * @param fgColor Foreground color [R, G, B] for blips
   * @param brightColor Bright color [R, G, B] for the starship
   */
  render(
    state: GameState,
    imageData: ImageData,
    pfYOffset: number,
    fgColor: [number, number, number],
    brightColor: [number, number, number],
  ): void {
    if (state.viewMode !== ViewMode.LongRangeScan) return;

    const data = imageData.data;
    const imgWidth = imageData.width;

    // Draw the starship shape at center (5 vertical lines)
    // Based on DRAWLINESTAB offset $31: lines at columns 78-82, rows ~50-55
    const shipLines: [number, number, number][] = [
      // [column, startRow, height]
      [PF_CENTER_X - 2, PF_CENTER_Y + 3, 2],
      [PF_CENTER_X - 1, PF_CENTER_Y + 2, 2],
      [PF_CENTER_X,     PF_CENTER_Y,     5],
      [PF_CENTER_X + 1, PF_CENTER_Y + 2, 2],
      [PF_CENTER_X + 2, PF_CENTER_Y + 3, 2],
    ];

    for (const [col, startRow, height] of shipLines) {
      for (let r = 0; r < height; r++) {
        const row = startRow + r;
        if (col >= 0 && col < PF_WIDTH && row >= 0 && row < PF_HEIGHT) {
          const idx = ((row + pfYOffset) * imgWidth + col) * 4;
          data[idx] = brightColor[0];
          data[idx + 1] = brightColor[1];
          data[idx + 2] = brightColor[2];
          data[idx + 3] = 255;
        }
      }
    }

    // Check if LRS subsystem is destroyed
    if (state.subsystemDamage[4] >= 2) return; // SubSystem.SectorScan = 4

    // Draw blips for space objects (indices 5..maxSpaceObjIndex)
    for (let i = NUM_PLAYER_OBJECTS; i <= state.maxSpaceObjIndex; i++) {
      // Negative coordinates are two's complement: ABS(hi) = hi ^ $FF (asm lines 3573-3585)
      const zSign = state.obj.zSign[i];
      const zHi = zSign === POS_SIGN_POS ? state.obj.zHi[i] : state.obj.zHi[i] ^ 0xFF;
      const xSign = state.obj.xSign[i];
      const xHi = xSign === POS_SIGN_POS ? state.obj.xHi[i] : state.obj.xHi[i] ^ 0xFF;

      // Map z coordinate through MAPTO80
      const zOffset = MAPTO80[zHi];
      let row: number;
      if (zSign === POS_SIGN_POS) {
        // Positive z → below center
        row = PF_CENTER_Y + zOffset;
      } else {
        // Negative z → above center
        row = PF_CENTER_Y - zOffset - 1;
      }

      // Map x coordinate through MAPTO80
      const xOffset = MAPTO80[xHi];
      let col: number;
      if (xSign === POS_SIGN_POS) {
        // Positive x → right of center
        col = PF_CENTER_X + xOffset;
      } else {
        // Negative x → left of center
        col = PF_CENTER_X - xOffset - 1;
      }

      // Draw the blip (single pixel)
      if (col >= 0 && col < PF_WIDTH && row >= 0 && row < PF_HEIGHT) {
        const idx = ((row + pfYOffset) * imgWidth + col) * 4;
        data[idx] = fgColor[0];
        data[idx + 1] = fgColor[1];
        data[idx + 2] = fgColor[2];
        data[idx + 3] = 255;
      }
    }
  }
}
