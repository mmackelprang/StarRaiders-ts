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
import { PF_WIDTH, PF_LINES } from '../constants';
import { ShapeType, ViewMode } from '../types';
import { viewRangeHi } from '../game/Combat';
import { DrawnShape, drawnShape } from '../game/DrawnShapes';
import { shimmer } from './Shimmer';

/**
 * PLAYER0 is in front of PLAYER1 and so on (asm lines 2825-2829). But in the front view of a
 * starbase sector PLAYER4, the transfer vessel, is in front of them all (asm lines 6022-6033).
 */
export function playersBackToFront(state: GameState): readonly number[] {
  return state.isStarbaseSector && state.viewMode === ViewMode.Front ? [3, 2, 1, 0, 4] : [4, 3, 2, 1, 0];
}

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

    for (const i of playersBackToFront(state)) {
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
    // A basestar changes hue and brightness at random (asm lines 3760-3762)
    const random = shapeType === ShapeType.ZylonBasestar ? Math.floor(shimmer(state.count256) * 256) : 0;
    const color = (hue | brightness) ^ pulse ^ random;
    renderShape(shape, color, imageData, pfYOffset);
  }
}

/** Draw the part of a shape that is inside the space view, in an Atari color */
export function renderShape(shape: DrawnShape, color: number, imageData: ImageData, pfYOffset: number): void {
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
