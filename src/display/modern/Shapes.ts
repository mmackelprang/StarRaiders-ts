/**
 * Smooth outlines, traced from the largest classic sprite of each type.
 *
 * Units are those of the sprite: x in columns, y in scan lines (a column is 12/7 lines wide),
 * from the middle of the shape at its largest size.
 */

import { PLSHAP1TAB, PLSHAP2TAB } from '../../data/ShapeTables';
import { PLSHAPOFFTAB, SHAPE_USES_TABLE1, shapeLines } from '../../data/ShapeMetadata';
import { ShapeType } from '../../types';

/** A straight edge to [x, y], or a curve with control point [cx, cy] to [x, y] */
export type Edge = [x: number, y: number] | [cx: number, cy: number, x: number, y: number];

export interface Outline {
  /** Width of the sprite this was traced from, in columns */
  columns: number;
  /** The first edge is the starting point. The last one ends there or is closed by a line */
  edges: Edge[];
  /** Dark openings: middle and radii */
  openings: { x: number; y: number; rx: number; ry: number }[];
}

type Opening = Outline['openings'][number];

/** Complete an outline from its right half, listed from the top middle to the bottom middle */
function mirrored(columns: number, right: Edge[], openings: Opening[] = []): Outline {
  const edges = [...right];
  for (let i = right.length - 1; i > 0; i--) {
    const [x, y] = right[i - 1].slice(-2);
    const edge = right[i];
    edges.push(edge.length === 4 ? [-edge[0], edge[1], -x, y] : [-x, y]);
  }
  return {
    columns, edges,
    openings: openings.flatMap(o => (o.x === 0 ? [o] : [o, { ...o, x: -o.x }])),
  };
}

const FIGHTER = mirrored(8, [
  [0, -2], [1.4, -2, 2, -1], [3.1, -0.8], [3.1, -5.4], [3.4, -6], [3.7, -6], [4, -5.4],
  [4, 5.4], [3.7, 6], [3.4, 6], [3.1, 5.4], [3.1, 0.8], [2, 1], [1.4, 2, 0, 2],
]);

const CRUISER = mirrored(8, [
  [0, -4.5], [0.9, -4.5, 1.3, -3.9], [3, -2.3], [3.8, -1.2, 4, 0.8], [4, 4.1], [3.6, 4.5], [3.2, 4.1],
  [3, 1.7], [1.7, -0.3], [1.1, -0.3], [0.95, 0.4], [0.6, 0.9, 0, 0.9],
]);

const BASESTAR = mirrored(8, [
  [0, -5], [0.7, -5, 1.3, -4.2], [2.6, -2.8], [4, -1.4], [3.8, -1], [1, -1], [1, 1], [3.8, 1],
  [4, 1.4], [2.6, 2.8], [1.3, 4.2], [0.7, 5, 0, 5],
]);

/** Centre and wings are one outline, so there are no seams */
const STARBASE = mirrored(24, [
  [0, -8], [2.2, -8, 3.2, -6.7], [3.9, -5.8, 4.4, -4.2], [6.8, -3.5], [10, -2, 12, 0.1],
  [12, 0.9], [10, 2.7, 7.6, 3.5], [5.4, 5.2], [4, 5.9], [3.2, 7.6], [2.9, 8], [0, 8],
], [
  { x: 0, y: 0, rx: 1, ry: 1.2 },
  { x: 4.6, y: 0.5, rx: 0.55, ry: 0.6 },
  { x: 6.6, y: 0.5, rx: 0.55, ry: 0.6 },
  { x: 8.6, y: 0.5, rx: 0.55, ry: 0.6 },
]);

const TRANSFER_VESSEL = mirrored(8, [
  [0, -8], [1.5, -8], [2, -7.2], [2, -4.4], [3, -3.6], [3, -0.4], [4, 0.2], [4, 2], [3, 2.2],
  [3, 7.6], [2.75, 8], [2.25, 8], [2, 7.6], [2, 2.2], [0, 2.2],
], [
  { x: 0, y: -5.6, rx: 1, ry: 0.65 },
  { x: 1.6, y: -0.6, rx: 0.45, ry: 0.6 },
]);

const METEOR: Outline = {
  columns: 8,
  edges: [
    [-0.8, -7.8], [1.4, -7.4], [2.9, -5.2], [3.7, -2.6], [3.6, 0.4], [4, 2.4], [2.9, 5.1],
    [1.2, 7.9], [-1.1, 7.5], [-2.8, 5.4], [-3.9, 2], [-3.6, -1.1], [-3.8, -2.7], [-2.7, -5.6],
  ],
  openings: [
    { x: -1.2, y: -2.6, rx: 0.7, ry: 1.1 },
    { x: 1.4, y: 1.4, rx: 0.9, ry: 1.3 },
    { x: -0.9, y: 4.2, rx: 0.5, ry: 0.8 },
  ],
};

/** Outlines by shape type. Torpedoes are round, and the warp marker is made of lines */
export const OUTLINES: Partial<Record<ShapeType, Outline>> = {
  [ShapeType.ZylonFighter]: FIGHTER,
  [ShapeType.ZylonCruiser]: CRUISER,
  [ShapeType.ZylonBasestar]: BASESTAR,
  [ShapeType.StarbaseCenter]: STARBASE,
  [ShapeType.TransferVessel]: TRANSFER_VESSEL,
  [ShapeType.Meteor]: METEOR,
};

/** A Zylon ship on the Galactic Chart: the fighter, simple and bold enough to be recognised when it is tiny */
export const CHART_ZYLON: Outline = mirrored(8, [
  [0, -2.6], [1.6, -2.6, 2.3, -1.6], [2.3, -6], [4, -6], [4, 6], [2.3, 6], [2.3, 1.6], [1.6, 2.6, 0, 2.6],
]);

/** Our ship from above, in the Long-Range Scan */
export const SCAN_SHIP: Outline = mirrored(5, [
  [0, -5], [0.45, -4.4, 0.6, -1.6], [2.4, 2.4], [2.4, 4.6], [0.7, 3.2], [0, 3.9],
]);

/** The four corners of the warp marker, each a line through 3 points */
export const WARP_MARKER: [number, number][][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
  .map(([x, y]) => [[x, 6 * y], [x, 1.5 * y], [3.5 * x, 1.5 * y]]);

/** Distances covered by a classic shape cell, 0 (nearest) to 7: asm lines 3731-3751 */
const CELL_START = [0, 0x200, 0x400, 0x600, 0x800, 0xA00, 0xC00, 0xE00];
const CELL_MIDDLE = CELL_START.map((start, cell) => (start + (CELL_START[cell + 1] ?? 0x2000)) / 2);

/** Widest part of a classic sprite in columns, for each shape cell */
function spriteColumns(shape: ShapeType): number[] {
  const table = SHAPE_USES_TABLE1[shape] ? PLSHAP1TAB : PLSHAP2TAB;
  return CELL_START.map((_, cell) => {
    let bits = 0;
    for (let line = 0; line < shapeLines(shape, cell); line++) bits |= table[PLSHAPOFFTAB[shape][cell] + line];
    return bits === 0 ? 0 : (31 - Math.clz32(bits)) - (31 - Math.clz32(bits & -bits)) + 1;
  });
}

const COLUMNS = new Map<ShapeType, number[]>();

function columnsPerCell(shape: ShapeType): number[] {
  let columns = COLUMNS.get(shape);
  if (!columns) {
    columns = spriteColumns(shape);
    if (shape === ShapeType.StarbaseCenter) {
      // The wings reach out from both sides of the centre, which is 8 columns wide with them
      const wing = spriteColumns(ShapeType.StarbaseRight);
      columns = columns.map((c, cell) => (wing[cell] > 0 ? 8 + 2 * wing[cell] : c));
    }
    COLUMNS.set(shape, columns);
  }
  return columns;
}

/**
 * Width of a shape in columns at a distance in KM. It equals the classic sprite in the middle
 * of each classic size step, and changes evenly between them and before the first. It stays at
 * least as wide as the last, so that nothing fades from view before it vanishes.
 */
export function shapeColumns(shape: ShapeType, distance: number): number {
  const columns = columnsPerCell(shape);
  if (shape === ShapeType.HyperwarpMarker) return columns[0]; // Always the same size
  let cell = 0;
  while (cell < 6 && distance > CELL_MIDDLE[cell + 1]) cell++;
  const part = (distance - CELL_MIDDLE[cell]) / (CELL_MIDDLE[cell + 1] - CELL_MIDDLE[cell]);
  return Math.max(0.5, columns[7], columns[cell] + (columns[cell + 1] - columns[cell]) * part);
}
