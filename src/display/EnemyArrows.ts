/**
 * God mode's enemy arrows — not in the ROM. Where the Zylon ships of this sector are, when the
 * front or aft view does not show them. Both renderers draw what this module works out: classic
 * graphics as pixels, modern graphics as smooth shapes, in the same places.
 *
 * Pure reads of GameState; no game randoms.
 */

import { LINES_PER_ROW, PF_CENTER_X, PF_CENTER_Y, PF_HEIGHT, PF_LINES, PF_WIDTH, PIXEL_ASPECT } from '../constants';
import { GameState } from '../core/GameState';
import { isVisibleZylon } from '../game/GodMode';
import { isTargetAlive } from '../game/Tracking';
import { coordToSigned } from '../math/PositionVector';
import { ViewMode } from '../types';

export type EnemyArrow =
  /** Off screen: direction from the view centre in columns and rows, screen axes (y down), length 1 */
  | { kind: 'edge'; dx: number; dy: number }
  /** Projected inside the view but too far to draw: pixelColumn/pixelRow, and its slot for smooth motion */
  | { kind: 'far'; slot: number; column: number; row: number }
  /** On the other side of the ship for this view: drawn at the bottom centre */
  | { kind: 'behind' };

/**
 * Bright yellow: it stands out on black, on the green of the shields, on the dark orange of red
 * alert (0x42) and on the purple of a hit (0x52), and differs from the grey Zylons, purple
 * torpedoes, green meteors and crosshairs. Orange starbases never share a sector with arrows
 */
export const ARROW_COLOR = 0x1E;

/** Edge arrows stand this far inside the space view, in columns and rows */
const INSET_COLUMNS = 7;
const INSET_ROWS = 6;

/** A point in scan lines from the top left of the space view, in both directions */
export interface Point { x: number; y: number }

/** The arrows for the Zylon ships of this sector that the view does not draw now */
export function enemyArrows(state: GameState): EnemyArrow[] {
  const isSpaceView = state.viewMode === ViewMode.Front || state.viewMode === ViewMode.Aft;
  const ships = state.galaxyMap[state.currentSector];
  if (state.isGameOver) return []; // Not on a mission's end screen
  if (!state.godMode || !isSpaceView || state.warpState !== 0 || state.isStarbaseSector || ships < 1 || ships > 4) {
    return [];
  }

  const arrows: EnemyArrow[] = [];
  for (const i of [0, 1]) {
    if (!isTargetAlive(state, i) || isVisibleZylon(state, i)) continue;
    const inFront = state.viewMode === ViewMode.Front ? state.obj.zSign[i] === 1 : state.obj.zSign[i] === 0;
    if (!inFront) {
      arrows.push({ kind: 'behind' });
    } else if (state.pixelColumn[i] >= 0 && state.pixelRow[i] >= 0) {
      arrows.push({ kind: 'far', slot: i, column: state.pixelColumn[i], row: state.pixelRow[i] });
    } else {
      // As the projection draws it: +x to the right in both views, +y up
      const x = coordToSigned(state.getX(i));
      const y = -coordToSigned(state.getY(i));
      const length = Math.hypot(x, y);
      if (length > 0) arrows.push({ kind: 'edge', dx: x / length, dy: y / length });
    }
  }
  return arrows;
}

/**
 * Where the ray from the view centre meets the edge of the space view, a little inside: column and row.
 * The direction must not be zero; enemyArrows never gives a zero one
 */
export function edgePoint({ dx, dy }: { dx: number; dy: number }): { column: number; row: number } {
  const halfWidth = PF_CENTER_X - INSET_COLUMNS;
  const halfHeight = Math.min(PF_CENTER_Y, PF_HEIGHT - 1 - PF_CENTER_Y) - INSET_ROWS;
  const t = Math.min(dx === 0 ? Infinity : halfWidth / Math.abs(dx), dy === 0 ? Infinity : halfHeight / Math.abs(dy));
  return { column: PF_CENTER_X + dx * t, row: PF_CENTER_Y + dy * t };
}

/** Middle of a column and row, in scan lines from the top left of the space view */
export function pointOf(column: number, row: number): Point {
  return { x: column * PIXEL_ASPECT, y: row * LINES_PER_ROW + 1 };
}

/**
 * Filled outlines of an arrow, in scan lines from the top left of the space view; none for 'far'.
 * An edge direction is non-zero
 */
export function arrowShapes(arrow: EnemyArrow): Point[][] {
  if (arrow.kind === 'far') return [];
  if (arrow.kind === 'behind') {
    // Turn around: two chevrons pointing down, at the bottom centre
    const x = PF_CENTER_X * PIXEL_ASPECT;
    return [PF_LINES - 16, PF_LINES - 8].map(y => CHEVRON.map(([dx, dy]) => ({ x: x + dx, y: y + dy })));
  }
  const { column, row } = edgePoint(arrow);
  // In scan lines, as the screen shows it: a column is PIXEL_ASPECT lines wide, a row 2 lines tall
  const ux = arrow.dx * PIXEL_ASPECT;
  const uy = arrow.dy * LINES_PER_ROW;
  const length = Math.hypot(ux, uy);
  const [u, v] = [ux / length, uy / length];
  const centre = pointOf(column, row);
  // Along the direction and to its side: a head longer than it is wide, on a shaft
  return [ARROW.map(([along, side]) => ({ x: centre.x + u * along - v * side, y: centre.y + v * along + u * side }))];
}

/** An arrow pointing along +x, around its middle: tip, head, shaft. In scan lines */
const ARROW: readonly [number, number][] = [
  [10, 0], [-1, 5.5], [-1, 1.7], [-9, 1.7], [-9, -1.7], [-1, -1.7], [-1, -5.5],
];
/** A V pointing down, 14 lines wide and 7 tall, with arms 3 lines thick */
const CHEVRON: readonly [number, number][] = [
  [-7, -3.5], [0, 0], [7, -3.5], [7, -0.5], [0, 3.5], [-7, -0.5],
];

/** Whether a point is inside a polygon (even-odd rule) */
export function isInside(p: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = [polygon[i], polygon[j]];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + ((p.y - a.y) * (b.x - a.x)) / (b.y - a.y)) inside = !inside;
  }
  return inside;
}

/** Half the width and height of the brackets of a far marker, in scan lines */
export const FAR_HALF = 4;

/** Classic graphics: the arrows as pixels into the picture, over the space view only */
export function renderEnemyArrows(state: GameState, imageData: ImageData, yOffset: number, color: [number, number, number]): void {
  const { data, width } = imageData;
  const plot = (column: number, line: number) => {
    if (column < 0 || column >= PF_WIDTH || line < 0 || line >= PF_LINES) return;
    const idx = ((line + yOffset) * width + column) * 4;
    data[idx] = color[0];
    data[idx + 1] = color[1];
    data[idx + 2] = color[2];
    data[idx + 3] = 255;
  };

  for (const arrow of enemyArrows(state)) {
    if (arrow.kind === 'far') {
      // A pair of brackets [ ] around the place
      const line = arrow.row * LINES_PER_ROW + 1;
      for (let d = -FAR_HALF + 1; d <= FAR_HALF - 1; d++) {
        plot(arrow.column - 3, line + d);
        plot(arrow.column + 3, line + d);
      }
      for (const d of [-FAR_HALF + 1, FAR_HALF - 1]) {
        plot(arrow.column - 2, line + d);
        plot(arrow.column + 2, line + d);
      }
      continue;
    }
    for (const shape of arrowShapes(arrow)) {
      const xs = shape.map(p => p.x / PIXEL_ASPECT);
      const ys = shape.map(p => p.y);
      for (let line = Math.floor(Math.min(...ys)); line <= Math.ceil(Math.max(...ys)); line++) {
        for (let column = Math.floor(Math.min(...xs)); column <= Math.ceil(Math.max(...xs)); column++) {
          if (isInside({ x: (column + 0.5) * PIXEL_ASPECT, y: line + 0.5 }, shape)) plot(column, line);
        }
      }
    }
  }
}
