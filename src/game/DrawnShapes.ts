/**
 * Where the shape of a PLAYER is drawn, and whether two shapes touch. Drawing and hits both
 * use this, so what looks like a hit is one, in every graphics mode.
 *
 * Asm reference: lines 3690-3751 and 6967, collision registers of the hardware.
 */

import { GameState } from '../core/GameState';
import { PLSHAP1TAB, PLSHAP2TAB } from '../data/ShapeTables';
import { PLSHAPOFFTAB, SHAPE_USES_TABLE1, shapeLines } from '../data/ShapeMetadata';
import { LINES_PER_ROW, PF_LINES, PF_WIDTH } from '../constants';
import { ShapeType, ViewMode } from '../types';
import { isEmptyTarget, viewRangeHi } from './Combat';

/** Starbase wings start this many lines below the top of the centre (asm line 3714) */
const WING_LINES_DOWN = 4;
/** Shape cell of every PLAYER in the Long-Range Scan: a dot (asm lines 3687-3694) */
const SCAN_CELL = 6;
const SHAPE_WIDTH = 8;

export interface DrawnShape {
  /** Left column and top scan line in the space view, also outside of it */
  left: number;
  top: number;
  /** One byte for each scan line, the most significant bit is the leftmost pixel */
  bytes: readonly number[];
}

/** Shape cell of a PLAYER, 0 = nearest, 7 = farthest, or -1 if it is too far to be seen */
function shapeCell(state: GameState, i: number): number {
  if (state.viewMode === ViewMode.LongRangeScan) return SCAN_CELL;
  // Invisible at >= $2000 KM (asm lines 3731-3751)
  const range = viewRangeHi(state, i);
  return range >= 0x20 ? -1 : Math.min(range, 15) >> 1;
}

/** Offset of the dot that stands for a Zylon ship in the Long-Range Scan */
export const SCAN_DOT = 0x29;
/** Shapes that start below this Player/Missile row are not drawn (asm line 3728) */
const LAST_SHAPE_ROW = 204;

/**
 * PL0SHAPOFF of the ROM: which shape data a target shows in this game loop, or 0 if it is not
 * in view. Zylon ships and meteors go by it (asm lines 3676-3749).
 */
export function shapeOffset(state: GameState, i: number): number {
  if (state.viewMode === ViewMode.GalacticChart || isEmptyTarget(state, i)) return 0;
  if (state.playerRow[i] >= LAST_SHAPE_ROW) return 0;
  const cell = shapeCell(state, i);
  return cell < 0 ? 0 : PLSHAPOFFTAB[state.shapeType[i]][cell];
}

/**
 * First scan line of a shape. Shapes are centred on their object's row; the wings of a
 * starbase hang from the top of its centre.
 */
function topLine(shapeType: ShapeType, cell: number, row: number): number {
  const isWing = shapeType === ShapeType.StarbaseLeft || shapeType === ShapeType.StarbaseRight;
  const lines = shapeLines(isWing ? ShapeType.StarbaseCenter : shapeType, cell);
  const top = row * LINES_PER_ROW + 1 - (lines >> 1);
  return isWing ? top + WING_LINES_DOWN : top;
}

/** The shape of a PLAYER as drawn now, or null if it is not in view */
export function drawnShape(state: GameState, i: number): DrawnShape | null {
  return shapeAt(state, i, state.pixelColumn[i], state.pixelRow[i]);
}

/** The shape of a PLAYER if it were at a pixel */
export function shapeAt(state: GameState, i: number, column: number, row: number): DrawnShape | null {
  if (state.viewMode === ViewMode.GalacticChart || column < 0 || row < 0) return null;

  const cell = shapeCell(state, i);
  if (cell < 0) return null;

  const shapeType = state.shapeType[i];
  const table = SHAPE_USES_TABLE1[shapeType] ? PLSHAP1TAB : PLSHAP2TAB;
  const offset = PLSHAPOFFTAB[shapeType][cell];
  return {
    left: column - SHAPE_WIDTH / 2,
    top: topLine(shapeType, cell, row),
    bytes: table.slice(offset, offset + shapeLines(shapeType, cell)),
  };
}

/** True if two shapes have a pixel in common inside the space view */
export function shapesTouch(a: DrawnShape, b: DrawnShape): boolean {
  const shift = b.left - a.left;
  if (Math.abs(shift) >= SHAPE_WIDTH) return false;

  // Columns 0..159 of the view, as bits of a's bytes
  const visible = (0xFF >> Math.max(0, -a.left)) & (0xFF << Math.max(0, a.left + SHAPE_WIDTH - PF_WIDTH));
  const from = Math.max(a.top, b.top, 0);
  const to = Math.min(a.top + a.bytes.length, b.top + b.bytes.length, PF_LINES);
  for (let line = from; line < to; line++) {
    const other = b.bytes[line - b.top];
    const shifted = shift >= 0 ? other >> shift : other << -shift;
    if (a.bytes[line - a.top] & shifted & visible) return true;
  }
  return false;
}
