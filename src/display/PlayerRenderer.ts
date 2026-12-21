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
import { PLSHAPCOLORTAB, PLSHAPBRITTAB } from '../data/ShapeMetadata';
import { atariColorToRGB } from './AtariPalette';
import { PF_WIDTH, PF_LINES, NUM_PLAYER_OBJECTS } from '../constants';
import { ViewMode } from '../types';
import { viewRangeHi } from '../game/Combat';
import { drawnShape } from '../game/DrawnShapes';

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
    const shapeType = state.shapeType[index];
    const shape = drawnShape(state, index);
    if (!shape) return;

    // Range index: ABS(z) high byte limited to 0..15 selects the brightness (asm lines 3731-3751)
    const brightnessIdx = Math.min(viewRangeHi(state, index), 15);

    // Color: hue from color table, brightness from distance
    const colorEntry = PLSHAPCOLORTAB[shapeType];
    const hue = colorEntry & 0xF0;
    // For shape type 9 (hyperwarp marker), the color entry includes full brightness
    const brightness = (colorEntry & 0x0F) ? (colorEntry & 0x0F) : PLSHAPBRITTAB[brightnessIdx];
    // Brightness pulsates in a starbase sector (asm lines 3719-3722 and 3766)
    const pulse = state.isStarbaseSector ? state.count256 & 0x0F : 0;
    const color = (hue | brightness) ^ pulse;
    const [r, g, b] = atariColorToRGB(color);

    const data = imageData.data;
    const imgWidth = imageData.width;

    for (let line = 0; line < shape.bytes.length; line++) {
      const scanLine = shape.top + line;
      if (scanLine < 0 || scanLine >= PF_LINES) continue;

      const shapeByte = shape.bytes[line];

      // 8 pixels per byte, MSB = leftmost
      for (let bit = 0; bit < 8; bit++) {
        if (shapeByte & (0x80 >> bit)) {
          const pixCol = shape.left + bit;
          if (pixCol < 0 || pixCol >= PF_WIDTH) continue;

          const canvasIdx = ((scanLine + pfYOffset) * imgWidth + pixCol) * 4;
          data[canvasIdx] = r;
          data[canvasIdx + 1] = g;
          data[canvasIdx + 2] = b;
          data[canvasIdx + 3] = 255;
        }
      }
    }
  }
}
