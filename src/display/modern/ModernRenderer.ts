/**
 * Modern graphics: every screen as smooth shapes and text, at the full resolution of the canvas.
 *
 * All parts draw in scan lines of the classic 160x224 picture, in both directions, so circles
 * are round. A classic column is PIXEL_ASPECT lines wide.
 */

import { GameState } from '../../core/GameState';
import { PF_WIDTH, PF_Y_OFFSET, PIXEL_ASPECT, SCREEN_HEIGHT } from '../../constants';
import { END_SCREEN_DELAY } from '../../game/Mission';
import { ViewMode } from '../../types';
import { atariColorToRGB } from '../AtariPalette';
import { CompositeRenderer } from '../CompositeRenderer';
import { DisplayOptions } from '../DisplayOptions';
import { Renderer } from '../Renderer';
import { ScreenGeometry } from '../ScreenGeometry';
import { TitleScreen } from '../TitleScreen';
import { drawStatusBar, drawTitleBar } from './Bars';
import { ChartView } from './ChartView';
import { Glide } from './Glide';
import { drawChartHelp, drawHelp } from './HelpView';
import { Motion } from './Motion';
import { Glows, RGB } from './Paint';
import { ScanView } from './ScanView';
import { drawEndScreen, drawPause, drawTitleScreen, fillTitle } from './Screens';
import { SpaceView } from './SpaceView';

/** Duration of a change of colour in game steps. The FlashLimiter keeps a colour at least as long */
const FADE_STEPS = 10;

export class ModernRenderer implements Renderer {
  private readonly spaceView: SpaceView;
  private readonly scanView: ScanView;
  private readonly chartView = new ChartView();
  private readonly background = new Glide<RGB>(FADE_STEPS);
  private readonly bright = new Glide<RGB>(FADE_STEPS);
  private readonly bar = new Glide<RGB>(FADE_STEPS);
  /** Pictures drawn while paused. Fades go on then, although the game stands still */
  private pausedPictures = 0;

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

  render(state: GameState, alpha: number): void {
    const { motion } = this;
    if (state.isPaused) this.pausedPictures++;
    const fadeTime = motion.time(alpha) + this.pausedPictures;
    // The flash limits are shared, so that switching between the renderers cannot add flashes
    const signals = this.classic.signals(state);
    const [background, bright, bar] = [
      this.background.at(fadeTime, atariColorToRGB(signals.background)),
      this.bright.at(fadeTime, atariColorToRGB(signals.bright)),
      this.bar.at(fadeTime, atariColorToRGB(this.classic.panelColor(state))),
    ];

    const ctx = this.begin();
    if (state.viewMode === ViewMode.GalacticChart) {
      const { ship, target } = motion.chartMarkers(alpha);
      this.chartView.draw(ctx, state, ship, target, motion.time(alpha), bar);
    } else {
      ctx.save();
      ctx.translate(0, PF_Y_OFFSET);
      if (state.viewMode === ViewMode.LongRangeScan) this.scanView.draw(ctx, state, alpha, background);
      else this.spaceView.draw(ctx, state, alpha, background, bright);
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
