/**
 * Modern graphics: every screen as smooth shapes and text, at the full resolution of the canvas.
 *
 * All parts draw in scan lines of the classic 160x224 picture, in both directions, so circles
 * are round. A classic column is PIXEL_ASPECT lines wide.
 */

import { GameState } from '../../core/GameState';
import { PF_LINES, PF_WIDTH, PF_Y_OFFSET, PIXEL_ASPECT, SCREEN_HEIGHT } from '../../constants';
import { END_SCREEN_DELAY } from '../../game/Mission';
import { ViewMode } from '../../types';
import { atariColorToRGB } from '../AtariPalette';
import { CompositeRenderer } from '../CompositeRenderer';
import { DisplayOptions } from '../DisplayOptions';
import { ARROW_COLOR, arrowShapes, enemyArrows, FAR_HALF, pointOf } from '../EnemyArrows';
import { Renderer } from '../Renderer';
import { ScreenGeometry } from '../ScreenGeometry';
import { TitleScreen } from '../TitleScreen';
import { drawStatusBar, drawTitleBar } from './Bars';
import { ChartView } from './ChartView';
import { Glide } from './Glide';
import { drawChartHelp, drawHelp } from './HelpView';
import { Motion, projectSmooth } from './Motion';
import { css, Glows, RGB } from './Paint';
import { ScanView } from './ScanView';
import { drawEndScreen, drawPause, drawTitleScreen, fillTitle } from './Screens';
import { SpaceView } from './SpaceView';

/** Duration of a change of colour in frames. The FlashLimiter keeps a colour at least as long */
const FADE_FRAMES = 10;

export class ModernRenderer implements Renderer {
  private readonly spaceView: SpaceView;
  private readonly scanView: ScanView;
  private readonly chartView = new ChartView();
  private readonly background = new Glide<RGB>(FADE_FRAMES);
  private readonly bright = new Glide<RGB>(FADE_FRAMES);
  private readonly bar = new Glide<RGB>(FADE_FRAMES);

  constructor(
    private readonly screen: ScreenGeometry,
    private readonly classic: CompositeRenderer,
    private readonly motion: Motion,
    private readonly options: DisplayOptions,
  ) {
    const glows = new Glows();
    this.spaceView = new SpaceView(motion, glows);
    this.scanView = new ScanView(motion, glows);
  }

  render(state: GameState, progress: number, time: number): void {
    const { motion } = this;
    // The flash limits are shared, so that switching between the renderers cannot add flashes
    const signals = this.classic.signals(state);
    const [background, bright, bar] = [
      this.background.at(time, atariColorToRGB(signals.background)),
      this.bright.at(time, atariColorToRGB(signals.bright)),
      this.bar.at(time, atariColorToRGB(this.classic.panelColor(state))),
    ];

    const ctx = this.begin();
    if (state.viewMode === ViewMode.GalacticChart) {
      const { ship, target } = motion.chartMarkers(progress);
      this.chartView.draw(ctx, state, ship, target, motion.time(progress), bar);
    } else {
      ctx.save();
      ctx.translate(0, PF_Y_OFFSET);
      if (state.viewMode === ViewMode.LongRangeScan) this.scanView.draw(ctx, state, progress, background);
      else {
        this.spaceView.draw(ctx, state, progress, background, bright);
        drawEnemyArrows(ctx, state, motion, progress);
      }
      ctx.restore();
      drawStatusBar(ctx, state, bar);
    }
    drawTitleBar(ctx, state, bar);

    if (state.missionResult) drawEndScreen(ctx, state.missionResult, state.endScreenFrames >= END_SCREEN_DELAY);
    if (state.isPaused) drawPause(ctx, state.viewMode === ViewMode.GalacticChart);
    if (this.options.isHelpOpen && state.viewMode === ViewMode.GalacticChart) drawChartHelp(ctx, this.options.hasGamepad);
    else if (this.options.isHelpOpen) drawHelp(ctx, state.isGameOver ? 'end' : 'mission', this.options.hasGamepad);
  }

  renderTitle(title: TitleScreen): void {
    const ctx = this.begin();
    if (this.options.isHelpOpen) {
      fillTitle(ctx);
      drawHelp(ctx, 'title', this.options.hasGamepad);
    } else {
      drawTitleScreen(ctx, title);
    }
  }

  resize(): void {
    this.screen.resize();
  }

  /** The canvas, with a transform from scan lines */
  private begin(): CanvasRenderingContext2D {
    const { pageCtx } = this.screen;
    const { width, height } = pageCtx.canvas;
    // Rounded to whole pixels, the sides of the canvas differ a little in scale
    pageCtx.setTransform(width / (PF_WIDTH * PIXEL_ASPECT), 0, 0, height / SCREEN_HEIGHT, 0, 0);
    return pageCtx;
  }
}

/**
 * God mode: where the Zylon ships out of sight are, in the space view, from its top left.
 * Arrows at the edge and behind, brackets around a ship too far away to be drawn
 */
function drawEnemyArrows(ctx: CanvasRenderingContext2D, state: GameState, motion: Motion, progress: number): void {
  const arrows = enemyArrows(state);
  if (arrows.length === 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, PF_WIDTH * PIXEL_ASPECT, PF_LINES);
  ctx.clip();
  ctx.fillStyle = css(atariColorToRGB(ARROW_COLOR));
  for (const arrow of arrows) {
    if (arrow.kind === 'far') {
      // Where the ship glides between game steps, as SpaceView places ships; else the classic pixel
      const object = motion.view(arrow.slot, progress);
      const distance = object && (state.viewMode === ViewMode.Aft ? -object.z : object.z);
      const place = object && distance !== null ? projectSmooth(object.x, object.y, distance) : null;
      const { x, y } = place ? pointOf(place.column, place.row) : pointOf(arrow.column, arrow.row);
      const [side, bar, tip] = [FAR_HALF * 1.3, 0.9, 2];
      for (const sign of [-1, 1]) {
        const edge = x + sign * side - (sign > 0 ? bar : 0);
        ctx.fillRect(edge, y - FAR_HALF, bar, 2 * FAR_HALF);
        const tipLeft = sign > 0 ? edge - tip + bar : edge;
        ctx.fillRect(tipLeft, y - FAR_HALF, tip, bar);
        ctx.fillRect(tipLeft, y + FAR_HALF - bar, tip, bar);
      }
      continue;
    }
    for (const [first, ...rest] of arrowShapes(arrow)) {
      const path = new Path2D();
      path.moveTo(first.x, first.y);
      for (const p of rest) path.lineTo(p.x, p.y);
      path.closePath();
      ctx.fill(path);
    }
  }
  ctx.restore();
}
