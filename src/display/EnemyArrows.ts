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
  /** Projected inside the view but too far to draw: pixelColumn/pixelRow */
  | { kind: 'far'; column: number; row: number }
  /** On the other side of the ship for this view: drawn at the bottom centre */
  | { kind: 'behind' };

/** Red, unlike the grey Zylons, orange starbases, purple torpedoes and green crosshairs */
export const ARROW_COLOR = 0x46;

/** Edge arrows stand this far inside the space view, in columns and rows */
const INSET_COLUMNS = 5;
const INSET_ROWS = 4;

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
      arrows.push({ kind: 'far', column: state.pixelColumn[i], row: state.pixelRow[i] });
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

/** Filled triangles of an arrow, in scan lines from the top left of the space view; none for 'far'. An edge direction is non-zero */
export function arrowTriangles(arrow: EnemyArrow): Point[][] {
  if (arrow.kind === 'far') return [];
  if (arrow.kind === 'behind') {
    // Turn around: two chevrons pointing down, at the bottom centre
    const x = PF_CENTER_X * PIXEL_ASPECT;
    return [PF_LINES - 15, PF_LINES - 7].map(y => triangle({ x, y }, 0, 1));
  }
  const { column, row } = edgePoint(arrow);
  // In scan lines, as the screen shows it: a column is PIXEL_ASPECT lines wide, a row 2 lines tall
  const ux = arrow.dx * PIXEL_ASPECT;
  const uy = arrow.dy * LINES_PER_ROW;
  const length = Math.hypot(ux, uy);
  return [triangle(pointOf(column, row), ux / length, uy / length)];
}

/** An arrowhead around a point, pointing along a unit vector */
function triangle(centre: Point, ux: number, uy: number): Point[] {
  const [ahead, behind, half] = [4.5, 3.5, 4];
  const base = { x: centre.x - ux * behind, y: centre.y - uy * behind };
  return [
    { x: centre.x + ux * ahead, y: centre.y + uy * ahead },
    { x: base.x - uy * half, y: base.y + ux * half },
    { x: base.x + uy * half, y: base.y - ux * half },
  ];
}

/** Whether a point is inside a triangle, on either winding */
export function isInside(p: Point, [a, b, c]: Point[]): boolean {
  const side = (u: Point, v: Point) => (v.x - u.x) * (p.y - u.y) - (v.y - u.y) * (p.x - u.x);
  const [s1, s2, s3] = [side(a, b), side(b, c), side(c, a)];
  return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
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
    for (const tri of arrowTriangles(arrow)) {
      const xs = tri.map(p => p.x / PIXEL_ASPECT);
      const ys = tri.map(p => p.y);
      for (let line = Math.floor(Math.min(...ys)); line <= Math.ceil(Math.max(...ys)); line++) {
        for (let column = Math.floor(Math.min(...xs)); column <= Math.ceil(Math.max(...xs)); column++) {
          if (isInside({ x: (column + 0.5) * PIXEL_ASPECT, y: line + 0.5 }, tri)) plot(column, line);
        }
      }
    }
  }
}
