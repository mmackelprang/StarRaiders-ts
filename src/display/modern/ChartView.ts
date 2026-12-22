/**
 * Galactic Chart: the grid of 16 by 8 sectors, and the values below it. See GalacticChartRenderer.ts
 * for what they mean. As in classic graphics, one and two Zylon ships look the same.
 */

import { GC_COLUMNS, GC_ROWS, PF_WIDTH, PF_Y_OFFSET, PIXEL_ASPECT, SCREEN_HEIGHT } from '../../constants';
import { GameState } from '../../core/GameState';
import { ShapeType } from '../../types';
import { ChartPlace } from './Motion';
import { BLACK, COLORS, css, faint, fillIcon, fillSharp, mix, pulse, readable, RGB, roundRect, strokeSharp, WHITE } from './Paint';
import { CHART_ZYLON, OUTLINES } from './Shapes';
import { drawText, TextStyle } from './Text';

const CELL_COLUMNS = 8;
const CELL_LINES = 16;
const GRID_COLUMN = 16;
const LEFT = GRID_COLUMN * PIXEL_ASPECT;
const TOP = PF_Y_OFFSET + 16;
/** Middle of the empty strip above the grid */
export const CHART_STRIP = PF_Y_OFFSET + 8;
const CELL_WIDTH = CELL_COLUMNS * PIXEL_ASPECT;
const WIDTH = GC_COLUMNS * CELL_WIDTH;
const HEIGHT = GC_ROWS * CELL_LINES;

/**
 * Places of the ships of a group in a sector, from its middle, and their size. They stand closer
 * together than to the ships of the next sector, so that two groups do not look like one
 */
const GROUPS: Record<number, { size: number; places: [x: number, y: number][] }> = {
  2: { size: 0.35, places: [[-2.85, 0], [2.85, 0]] },
  3: { size: 0.35, places: [[0, -3], [-2.85, 3], [2.85, 3]] },
  4: { size: 0.35, places: [[-2.85, -3], [2.85, -3], [-2.85, 3], [2.85, 3]] },
};
/** Of the lines between the sectors: seen, but behind everything else */
const GRID_CONTRAST = 1.9;
/** Middle of the three rows of values */
const VALUE_ROWS = [172, 184, 196].map(line => line + 2);
const VALUE_COLUMN = 62;
/** Letters of the subsystems, in the order of subsystemDamage */
const SYSTEMS = 'PESCLR';
const SYSTEM_COLUMNS = 7.2;

export class ChartView {
  /** Draw the whole picture, except for the title bar's text */
  draw(ctx: CanvasRenderingContext2D, state: GameState, ship: ChartPlace, target: ChartPlace, time: number, background: RGB): void {
    ctx.fillStyle = css(background);
    ctx.fillRect(0, 0, PF_WIDTH * PIXEL_ASPECT, SCREEN_HEIGHT); // Also behind the title bar, or a seam shows
    this.drawSector(ctx, ship, readable(COLORS.light, background), 0.1 + 0.16 * pulse(time, 120));
    this.drawGrid(ctx, background);
    state.chartMap.forEach((content, sector) => this.drawContent(ctx, content, sector, background));
    this.drawMarkers(ctx, ship, target, background);
    this.drawValues(ctx, state, background);
  }

  private drawGrid(ctx: CanvasRenderingContext2D, background: RGB): void {
    ctx.fillStyle = css(faint(COLORS.mint, background, GRID_CONTRAST));
    for (let c = 1; c < GC_COLUMNS; c++) fillSharp(ctx, LEFT + c * CELL_WIDTH - 0.2, TOP, 0.4, HEIGHT);
    for (let r = 1; r < GC_ROWS; r++) fillSharp(ctx, LEFT, TOP + r * CELL_LINES - 0.2, WIDTH, 0.4);
    ctx.fillStyle = css(readable(COLORS.mint, background));
    strokeSharp(ctx, LEFT, TOP, LEFT + WIDTH, TOP + HEIGHT, 0.8);
  }

  /** Light up the sector that a marker is in */
  private drawSector(ctx: CanvasRenderingContext2D, { column, row }: ChartPlace, color: RGB, opacity: number): void {
    ctx.fillStyle = css(color, opacity);
    const x = LEFT + Math.floor(Math.round(column) / CELL_COLUMNS) * CELL_WIDTH;
    fillSharp(ctx, x, TOP + Math.floor(Math.round(row) / CELL_LINES) * CELL_LINES, CELL_WIDTH, CELL_LINES);
  }

  private drawContent(ctx: CanvasRenderingContext2D, content: number, sector: number, background: RGB): void {
    if (content === 0) return;
    const x = LEFT + (sector % GC_COLUMNS + 0.5) * CELL_WIDTH;
    const y = TOP + (Math.floor(sector / GC_COLUMNS) + 0.5) * CELL_LINES;
    ctx.fillStyle = css(readable(COLORS.mint, background));
    if (content >= 5) { // A starbase, with the dark opening in its middle
      fillIcon(ctx, OUTLINES[ShapeType.StarbaseCenter]!, x, y, 0.26);
      ctx.fillStyle = css(background);
      ctx.beginPath();
      ctx.arc(x, y, 0.8, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    const { size, places } = GROUPS[Math.max(2, content)];
    for (const [dx, dy] of places) fillIcon(ctx, CHART_ZYLON, x + dx, y + dy, size);
  }

  /** Our ship is a dot, the warp destination a ring around the place */
  private drawMarkers(ctx: CanvasRenderingContext2D, ship: ChartPlace, target: ChartPlace, background: RGB): void {
    const x = (place: ChartPlace) => LEFT + (place.column + 0.5) * PIXEL_ASPECT;
    const y = (place: ChartPlace) => TOP + place.row + 0.5;
    const dark = css(mix(background, BLACK, 0.5));
    const circle = (cx: number, cy: number, radius: number) => {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    };
    circle(x(ship), y(ship), 2.6);
    ctx.fillStyle = dark;
    ctx.fill();
    circle(x(ship), y(ship), 1.8);
    ctx.fillStyle = css(WHITE);
    ctx.fill();

    for (const [style, width] of [[dark, 2.4], [css(readable(COLORS.orange, background)), 1.1]] as const) {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      circle(x(target), y(target), 4.4);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        ctx.moveTo(x(target) + dx * 3.2, y(target) + dy * 3.2);
        ctx.lineTo(x(target) + dx * 6.4, y(target) + dy * 6.4);
      }
      ctx.stroke();
    }
  }

  private drawValues(ctx: CanvasRenderingContext2D, state: GameState, background: RGB): void {
    const date = String(state.starDate).padStart(4, '0');
    const rows: [string, string, RGB][] = [
      ['WARP ENERGY', String(state.chartEnergy * 10).padStart(4, '0'), COLORS.mint],
      ['TARGETS', String(state.chartTargets), COLORS.orange],
      ['STAR DATE', `${date.slice(0, 2)}.${date.slice(2)}`, COLORS.lightPink],
    ];
    rows.forEach(([label, value, normalColor], i) => {
      const color = readable(normalColor, background);
      drawText(ctx, label, GRID_COLUMN, VALUE_ROWS[i], { size: 5.4, color, maxWidth: VALUE_COLUMN - GRID_COLUMN - 2 });
      drawText(ctx, value, VALUE_COLUMN, VALUE_ROWS[i], { size: 6, color, weight: 700, isReadout: true });
    });

    const first = GRID_COLUMN + GC_COLUMNS * CELL_COLUMNS - SYSTEMS.length * SYSTEM_COLUMNS;
    drawText(ctx, 'DC', first - 3, VALUE_ROWS[1], { size: 5.4, color: readable(COLORS.mint, background), align: 'right' });
    [...SYSTEMS].forEach((letter, i) => {
      this.drawSystem(ctx, letter, first + (i + 0.5) * SYSTEM_COLUMNS, VALUE_ROWS[1], state.subsystemDamage[i], background);
    });
  }

  /** A letter that works is plain, a damaged one has a frame, and a destroyed one stands out from a filled box */
  private drawSystem(ctx: CanvasRenderingContext2D, letter: string, column: number, y: number, damage: number, background: RGB): void {
    const color = readable([COLORS.mint, COLORS.orange, COLORS.lightPink][damage], background);
    const style: TextStyle = { size: 5.4, color, weight: 700, align: 'center' };
    if (damage > 0) {
      const [w, h] = [SYSTEM_COLUMNS * PIXEL_ASPECT - 1.8, 10];
      ctx.beginPath();
      roundRect(ctx, column * PIXEL_ASPECT - w / 2, y - h / 2, w, h, 2);
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = ctx.fillStyle = css(color);
      if (damage === 1) ctx.stroke();
      else ctx.fill();
    }
    drawText(ctx, letter, column, y, damage === 2 ? { ...style, color: background } : style);
  }
}
