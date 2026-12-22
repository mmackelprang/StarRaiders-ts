/**
 * Lines drawn on the PLAYFIELD: cross hairs, Attack Computer and our ship in the
 * Long-Range Scan. Extracted from DRAWLINESTAB at asm lines 10610-10644.
 */

/** Pixel column and row of the first pixel, direction, and length in pixels */
export type DrawLine = readonly [column: number, row: number, direction: 'right' | 'down', length: number];

/** Front view: cross hairs, and the frame of the Attack Computer */
const FRONT_ONLY: readonly DrawLine[] = [
  [80, 40, 'down', 7],
  [80, 54, 'down', 7],
  [119, 70, 'right', 30],
  [119, 86, 'right', 30],
  [119, 70, 'down', 17],
  [148, 70, 'down', 17],
  [120, 78, 'right', 6],
  [126, 75, 'right', 15],
  [126, 81, 'right', 15],
  [141, 78, 'right', 7],
  [133, 71, 'down', 4],
  [126, 76, 'down', 5],
  [140, 76, 'down', 5],
  [133, 82, 'down', 4],
];

/** Aft view: only the horizontal cross hairs */
export const AFT_LINES: readonly DrawLine[] = [
  [62, 50, 'right', 15],
  [84, 50, 'right', 15],
];

export const FRONT_LINES: readonly DrawLine[] = [...FRONT_ONLY, ...AFT_LINES];

/** Our ship in the Long-Range Scan */
export const SHIP_LINES: readonly DrawLine[] = [
  [78, 53, 'down', 2],
  [79, 52, 'down', 2],
  [80, 50, 'down', 5],
  [81, 52, 'down', 2],
  [82, 53, 'down', 2],
];

/** The blip of the Attack Computer, one byte per row. Asm: BLIPSHAPTAB at line 11388 */
export const BLIPSHAPTAB: readonly number[] = [
  0x84, // #....#..
  0xB4, // #.##.#..
  0xFC, // ######..
  0xB4, // #.##.#..
  0x84, // #....#..
];
