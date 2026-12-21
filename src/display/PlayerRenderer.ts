/**
 * PLAYER sprite renderer — draws 8px-wide hardware sprites over the playfield.
 *
 * Asm reference: UPDPLR subroutine.
 *
 * Each of the 5 PLAYER objects (indices 0-4) has:
 * - A shape type (determines which sprite bitmap to use)
 * - A distance cell (0-7, from the range index) for LOD selection
 * - Color = hue from PLSHAPCOLORTAB + brightness from PLSHAPBRITTAB
 */

import { GameState } from '../core/GameState';
import { PLSHAP1TAB, PLSHAP2TAB } from '../data/ShapeTables';
import {
  PLSHAPOFFTAB, PLSHAPHEIGHTTAB, PLSHAPCOLORTAB,
  PLSHAPBRITTAB, SHAPE_USES_TABLE1,
} from '../data/ShapeMetadata';
import { atariColorToRGB } from './AtariPalette';
import { PF_WIDTH, PF_HEIGHT, NUM_PLAYER_OBJECTS } from '../constants';
import { ViewMode } from '../types';
import { viewRangeHi } from '../game/Combat';

export class PlayerRenderer {
  /**
   * Render all PLAYER sprites into an ImageData buffer.
   * PLAYERs are drawn on top of the playfield.
   *
   * @param state Game state
   * @param imageData Target image buffer
   * @param pfYOffset Y offset of playfield area in the image
   */
  renderPlayers(state: GameState, imageData: ImageData, pfYOffset: number): void {
    if (state.viewMode === ViewMode.GalacticChart ||
        state.viewMode === ViewMode.LongRangeScan) {
      return;
    }

    for (let i = 0; i < NUM_PLAYER_OBJECTS; i++) {
      this.renderPlayer(state, i, imageData, pfYOffset);
    }
  }

  private renderPlayer(
    state: GameState, index: number,
    imageData: ImageData, pfYOffset: number,
  ): void {
    const col = state.pixelColumn[index];
    const row = state.pixelRow[index];

    // Skip if off-screen
    if (col < 0 || row < 0) return;

    const shapeType = state.shapeType[index];
    if (shapeType >= PLSHAPOFFTAB.length) return;

    // Range index: ABS(z) high byte limited to 0..15; invisible at >= $2000 KM.
    // It selects brightness and shape cell (asm lines 3731-3751).
    const range = viewRangeHi(state, index);
    if (range >= 0x20) return;
    const brightnessIdx = Math.min(range, 15);
    const cell = brightnessIdx >> 1; // 0=closest, 7=farthest

    // Look up shape metadata
    const height = PLSHAPHEIGHTTAB[shapeType]?.[cell] ?? 0;
    if (height === 0) return;

    const offset = PLSHAPOFFTAB[shapeType]?.[cell] ?? 0;
    const table = SHAPE_USES_TABLE1[shapeType] ? PLSHAP1TAB : PLSHAP2TAB;

    // Color: hue from color table, brightness from distance
    const colorEntry = PLSHAPCOLORTAB[shapeType];
    const hue = colorEntry & 0xF0;
    // For shape type 9 (hyperwarp marker), the color entry includes full brightness
    const brightness = (colorEntry & 0x0F) ? (colorEntry & 0x0F) : PLSHAPBRITTAB[brightnessIdx];
    // Brightness pulsates in a starbase sector (asm lines 3719-3722 and 3766)
    const pulse = state.isStarbaseSector ? state.count256 & 0x0F : 0;
    const color = (hue | brightness) ^ pulse;
    const [r, g, b] = atariColorToRGB(color);

    // Center sprite vertically on the object's pixel row
    const startRow = row - Math.floor(height / 2);
    const data = imageData.data;
    const imgWidth = imageData.width;

    for (let line = 0; line < height; line++) {
      const scanRow = startRow + line;
      if (scanRow < 0 || scanRow >= PF_HEIGHT) continue;

      const shapeByte = table[offset + line] ?? 0;

      // 8 pixels per byte, MSB = leftmost
      for (let bit = 0; bit < 8; bit++) {
        if (shapeByte & (0x80 >> bit)) {
          const pixCol = col - 4 + bit; // Center horizontally (8px wide)
          if (pixCol < 0 || pixCol >= PF_WIDTH) continue;

          const canvasIdx = ((scanRow + pfYOffset) * imgWidth + pixCol) * 4;
          data[canvasIdx] = r;
          data[canvasIdx + 1] = g;
          data[canvasIdx + 2] = b;
          data[canvasIdx + 3] = 255;
        }
      }
    }
  }
}
