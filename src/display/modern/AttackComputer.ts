/**
 * Crosshairs and Attack Computer as thin sharp lines, in the places of the classic pixels
 * (AttackComputerRenderer.ts). The blip glides from one place to the next.
 */

import { LINES_PER_ROW, PIXEL_ASPECT } from '../../constants';
import { GameState } from '../../core/GameState';
import { isComputerWorking, LOCK_ON } from '../../game/AttackComputer';
import { ShapeType, ViewMode } from '../../types';
import { Glide } from './Glide';
import { COLORS, css, fillIcon, fillSharp, mix, roundRect, WHITE } from './Paint';
import { OUTLINES } from './Shapes';

/** Thickness of lines, in scan lines */
const THIN = 0.7;
/** The blip gets a new place every 11 game steps */
const BLIP_STEPS = 11;

/** From the middle of one classic pixel to the middle of another: column and row */
type Line = [column1: number, row1: number, column2: number, row2: number];

const HORIZONTAL_HAIRS: Line[] = [[62, 50, 76, 50], [84, 50, 98, 50]];
const VERTICAL_HAIRS: Line[] = [[80, 40, 80, 46], [80, 54, 80, 60]];
/** Between the outer and the inner frame */
const FRAME_LINES: Line[] = [[119.3, 78, 126, 78], [140, 78, 147.7, 78], [133, 70.3, 133, 75], [133, 81, 133, 85.7]];
const OUTER_FRAME: Line = [119, 70, 148, 86];
const INNER_FRAME: Line = [126, 75, 140, 81];

/** Marks that light up, by lock-on bit: column, row, columns, rows of the classic pixels */
const MARKS: [bit: number, column: number, row: number, columns: number, rows: number][] = [
  [LOCK_ON.x, 120, 76, 4, 1], [LOCK_ON.x, 144, 76, 4, 1],
  [LOCK_ON.y, 120, 80, 4, 1], [LOCK_ON.y, 144, 80, 4, 1],
  [LOCK_ON.z, 128, 84, 2, 2], [LOCK_ON.z, 136, 84, 2, 2],
];

/** Middle of a classic pixel, in scan lines */
const toX = (column: number) => (column + 0.5) * PIXEL_ASPECT;
const toY = (row: number) => (row + 0.5) * LINES_PER_ROW;

function drawLine(ctx: CanvasRenderingContext2D, [column1, row1, column2, row2]: Line): void {
  const [x, y] = [toX(column1), toY(row1)];
  fillSharp(ctx, x - THIN / 2, y - THIN / 2, toX(column2) - x + THIN, toY(row2) - y + THIN);
}

function drawFrame(ctx: CanvasRenderingContext2D, [left, top, right, bottom]: Line): void {
  for (const line of [[left, top, right, top], [left, bottom, right, bottom], [left, top, left, bottom], [right, top, right, bottom]]) {
    drawLine(ctx, line as Line);
  }
}

export class AttackComputer {
  private readonly blip = new Glide<[number, number]>(BLIP_STEPS);

  /** Draw into the front or aft view. Shows nothing while the computer is off or destroyed */
  draw(ctx: CanvasRenderingContext2D, state: GameState, time: number): void {
    if (!isComputerWorking(state)) return;
    ctx.fillStyle = css(COLORS.line);
    for (const hair of HORIZONTAL_HAIRS) drawLine(ctx, hair);
    if (state.viewMode !== ViewMode.Front) return;
    for (const hair of VERTICAL_HAIRS) drawLine(ctx, hair);

    // Space behind the display is a little darker, so that stars do not pass for the blip
    const [left, top, right, bottom] = OUTER_FRAME;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(toX(left), toY(top), toX(right) - toX(left), toY(bottom) - toY(top));
    ctx.fillStyle = css(COLORS.line);
    drawFrame(ctx, OUTER_FRAME);
    drawFrame(ctx, INNER_FRAME);
    for (const line of FRAME_LINES) drawLine(ctx, line);

    ctx.fillStyle = css(mix(COLORS.mark, WHITE, 0.35));
    ctx.beginPath();
    for (const [bit, column, row, columns, rows] of MARKS) {
      if (!(state.lockOnMarkers & bit)) continue;
      roundRect(ctx, column * PIXEL_ASPECT, row * LINES_PER_ROW, columns * PIXEL_ASPECT, rows * LINES_PER_ROW, 0.9);
    }
    ctx.fill();
    this.drawBlip(ctx, state, time);
  }

  private drawBlip(ctx: CanvasRenderingContext2D, state: GameState, time: number): void {
    // Classic graphics draw it row by row, starting anew every time; here it stays
    const isShown = state.blipRowsShown > 0 || state.blipCycle < 5;
    if (!isShown) return;
    // The classic blip is 6 columns by 5 rows, and blipRow moves down with every row drawn
    const place: [number, number] = [state.blipColumn + 3, state.blipRow - state.blipRowsShown + 2.5];
    const [column, row] = this.blip.at(time, place);
    ctx.fillStyle = css(mix(COLORS.mark, WHITE, 0.35));
    fillIcon(ctx, OUTLINES[ShapeType.ZylonFighter]!, column * PIXEL_ASPECT, row * LINES_PER_ROW, 0.75);
  }
}
