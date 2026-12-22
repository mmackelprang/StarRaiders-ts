/**
 * Cross hairs and Attack Computer, over the front and aft view.
 *
 * Asm reference: UPDSCREEN at lines 7251-7267, DRAWLINES at line 4208, UPDATTCOMP at line 4428.
 *
 * Vertical alignment: the cross hairs stay at the ROM's row 50, although the middle of the view
 * is row 48. Torpedoes start 256 KM below the line of sight and climb towards it, but pass far
 * targets while still one or two rows below. A simulated player who aims with row 50 needs 2.5
 * to 3 shots at near and middle distance and 8 at far, front and aft; with row 48 it would be
 * 4, 9 and 22. Docking is not affected: it needs the starbase in rows 40 to 47, above.
 *
 * A destroyed computer takes the cross hairs with it at once; in the ROM the last picture stays
 * until the view is changed.
 */

import { GameState } from '../core/GameState';
import { LINES_PER_ROW } from '../constants';
import { PFCOLORTAB } from '../data/ColorTables';
import { AFT_LINES, BLIPSHAPTAB, DrawLine, FRONT_LINES } from '../data/DrawLines';
import { isComputerWorking, LOCK_ON } from '../game/AttackComputer';
import { ViewMode } from '../types';
import { atariColorToRGB } from './AtariPalette';

/** Markers of COLOR2, by lock-on bit (asm lines 4536-4579) */
const MARKERS: readonly [bit: number, line: DrawLine][] = [
  [LOCK_ON.x, [120, 76, 'right', 4]],
  [LOCK_ON.x, [144, 76, 'right', 4]],
  [LOCK_ON.y, [120, 80, 'right', 4]],
  [LOCK_ON.y, [144, 80, 'right', 4]],
  [LOCK_ON.z, [128, 84, 'right', 2]],
  [LOCK_ON.z, [128, 85, 'right', 2]],
  [LOCK_ON.z, [136, 84, 'right', 2]],
  [LOCK_ON.z, [136, 85, 'right', 2]],
];

/** Draw lines of the PLAYFIELD, two scan lines per row */
export function drawLines(lines: readonly DrawLine[], color: number, imageData: ImageData, yOffset: number): void {
  const rgba = [...atariColorToRGB(color), 255];
  for (const [column, row, direction, length] of lines) {
    for (let i = 0; i < length; i++) {
      const x = direction === 'right' ? column + i : column;
      const y = direction === 'down' ? row + i : row;
      for (let line = 0; line < LINES_PER_ROW; line++) {
        imageData.data.set(rgba, ((y * LINES_PER_ROW + line + yOffset) * imageData.width + x) * 4);
      }
    }
  }
}

/** Draw into the front or aft view. Shows nothing while the computer is off or destroyed */
export function renderAttackComputer(state: GameState, imageData: ImageData, yOffset: number): void {
  if (!isComputerWorking(state)) return;
  if (state.viewMode === ViewMode.Aft) drawLines(AFT_LINES, PFCOLORTAB[0], imageData, yOffset);
  if (state.viewMode !== ViewMode.Front) return;

  drawLines(FRONT_LINES, PFCOLORTAB[0], imageData, yOffset);
  const markers = MARKERS.filter(([bit]) => state.lockOnMarkers & bit).map(([, line]) => line);
  drawLines([...blipPixels(state), ...markers], PFCOLORTAB[1], imageData, yOffset);
}

function blipPixels(state: GameState): DrawLine[] {
  const pixels: DrawLine[] = [];
  const top = state.blipRow - state.blipRowsShown;
  for (let row = 0; row < state.blipRowsShown; row++) {
    for (let bit = 0; bit < 8; bit++) {
      if (BLIPSHAPTAB[row] & (0x80 >> bit)) pixels.push([state.blipColumn + bit, top + row, 'right', 1]);
    }
  }
  return pixels;
}
