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
  PLSHAPOFFTAB, PLSHAPCOLORTAB, PLSHAPBRITTAB, SHAPE_USES_TABLE1, shapeLines,
} from '../data/ShapeMetadata';
import { atariColorToRGB } from './AtariPalette';
import { PF_WIDTH, PF_LINES, LINES_PER_ROW } from '../constants';
import { ShapeType, ViewMode } from '../types';
import { viewRangeHi } from '../game/Combat';
import { shimmer } from './Shimmer';

/** Starbase wings start this many lines below the top of the centre (asm line 3714) */
const WING_LINES_DOWN = 4;

/**
 * First scan line of a shape, relative to the top of the space view. Shapes are centred
 * on their object's row; the wings of a starbase hang from the top of its centre.
 */
function topLine(shapeType: ShapeType, cell: number, row: number): number {
  const isWing = shapeType === ShapeType.StarbaseLeft || shapeType === ShapeType.StarbaseRight;
  const lines = shapeLines(isWing ? ShapeType.StarbaseCenter : shapeType, cell);
  const top = row * LINES_PER_ROW + 1 - (lines >> 1);
  return isWing ? top + WING_LINES_DOWN : top;
}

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
    const height = shapeLines(shapeType, cell);
    const offset = PLSHAPOFFTAB[shapeType][cell];
    const table = SHAPE_USES_TABLE1[shapeType] ? PLSHAP1TAB : PLSHAP2TAB;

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
    const [r, g, b] = atariColorToRGB(color);

    const startLine = topLine(shapeType, cell, row);
    const data = imageData.data;
    const imgWidth = imageData.width;

    for (let line = 0; line < height; line++) {
      const scanLine = startLine + line;
      if (scanLine < 0 || scanLine >= PF_LINES) continue;

      const shapeByte = table[offset + line] ?? 0;

      // 8 pixels per byte, MSB = leftmost
      for (let bit = 0; bit < 8; bit++) {
        if (shapeByte & (0x80 >> bit)) {
          const pixCol = col - 4 + bit; // Center horizontally (8px wide)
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
