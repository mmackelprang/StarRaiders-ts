/**
 * Composite renderer — combines all display layers.
 *
 * Screen layout (160×224 native, in scan lines):
 *   Lines   0-15:  Title line (GR2 double-height text, DLI colors)
 *   Lines  16-207: Playfield (GR7 2bpp graphics, 2 lines per row, normal colors)
 *   Lines 208-223: Control panel (GR1 text, DLI colors)
 *
 * In Galactic Chart view, the playfield + panel areas are replaced
 * by the sector grid + GC status panel.
 */

import { renderAttackComputer } from './AttackComputerRenderer';
import { Renderer } from './Renderer';
import { ScreenGeometry } from './ScreenGeometry';
import { PlayfieldRenderer } from './PlayfieldRenderer';
import { PlayerRenderer } from './PlayerRenderer';
import { ControlPanelRenderer } from './ControlPanelRenderer';
import { TitleLineRenderer, titleEndSlot, titleText } from './TitleLineRenderer';
import { GalacticChartRenderer } from './GalacticChartRenderer';
import { LongRangeScanRenderer } from './LongRangeScanRenderer';
import { GameState } from '../core/GameState';
import { PF_WIDTH, SCREEN_HEIGHT, PF_Y_OFFSET, PANEL_Y_OFFSET } from '../constants';
import { END_SCREEN_DELAY } from '../game/Mission';
import { atariColorToRGB } from './AtariPalette';
import { PFCOLORTAB } from '../data/ColorTables';
import { ViewMode } from '../types';
import { renderEndScreen } from './EndScreenRenderer';
import { FlashLimiter, SignalColors, panelBackground, signalColors } from './Signals';
import { DisplayOptions } from './DisplayOptions';
import { ChartHelp, renderHelp } from './HelpRenderer';
import { GOD_LEFT, TitleScreen, drawGodMarker, renderTitleScreen } from './TitleScreen';
import { ARROW_COLOR, renderEnemyArrows } from './EnemyArrows';

export class CompositeRenderer implements Renderer {
  private screen: ScreenGeometry;
  private playfield: PlayfieldRenderer;
  private playerRenderer: PlayerRenderer;
  private panelRenderer: ControlPanelRenderer;
  private titleRenderer: TitleLineRenderer;
  private gcRenderer: GalacticChartRenderer;
  private lrsRenderer: LongRangeScanRenderer;
  private flashLimiter = new FlashLimiter();
  private panelLimiter = new FlashLimiter(PFCOLORTAB[9]);
  private chartHelp = new ChartHelp();
  /** What DisplayOptions.switches was when the chart's help was last drawn */
  private helpSwitches = 0;
  private imageData: ImageData;

  constructor(screen: ScreenGeometry, private options: DisplayOptions) {
    this.screen = screen;
    this.playfield = new PlayfieldRenderer();
    this.playerRenderer = new PlayerRenderer();
    this.panelRenderer = new ControlPanelRenderer();
    this.titleRenderer = new TitleLineRenderer();
    this.gcRenderer = new GalacticChartRenderer();
    this.lrsRenderer = new LongRangeScanRenderer();
    this.imageData = screen.ctx.createImageData(PF_WIDTH, SCREEN_HEIGHT);
  }

  /** Get the control panel renderer for dynamic HUD updates */
  get panel(): ControlPanelRenderer {
    return this.panelRenderer;
  }

  /** Full-screen signals for every renderer, so that switching between them cannot add flashes */
  signals(state: GameState): SignalColors {
    const { background, bright } = signalColors(state);
    return { background: this.flashLimiter.apply(background, state), bright };
  }

  /** Background of the title and status bars and of the Galactic Chart, for every renderer */
  panelColor(state: GameState): number {
    return this.panelLimiter.apply(panelBackground(state), state);
  }

  /** Render a complete frame */
  render(state: GameState): void {
    const data = this.imageData.data;

    // --- Fill background regions ---
    const { background: spaceColor, bright } = this.signals(state);
    const [bgR, bgG, bgB] = atariColorToRGB(spaceColor);         // Normal BG
    const panelColor = this.panelColor(state);
    const [dliBgR, dliBgG, dliBgB] = atariColorToRGB(panelColor); // DLI BG

    for (let row = 0; row < SCREEN_HEIGHT; row++) {
      let r: number, g: number, b: number;
      if (row < PF_Y_OFFSET || row >= PANEL_Y_OFFSET) {
        r = dliBgR; g = dliBgG; b = dliBgB;
      } else if (state.viewMode === ViewMode.GalacticChart) {
        // GC view uses DLI background for the whole chart area
        r = dliBgR; g = dliBgG; b = dliBgB;
      } else {
        r = bgR; g = bgG; b = bgB;
      }

      for (let col = 0; col < PF_WIDTH; col++) {
        const idx = (row * PF_WIDTH + col) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }

    // --- View-dependent rendering ---
    if (state.viewMode === ViewMode.GalacticChart) {
      // Galactic Chart: sector grid + GC panel replace playfield + control panel
      this.gcRenderer.render(state, this.imageData, PF_Y_OFFSET, panelColor);

    } else if (state.viewMode === ViewMode.LongRangeScan) {
      // Long Range Scan: z-x plane map in playfield area
      this.lrsRenderer.render(state, this.imageData, PF_Y_OFFSET);

      // Normal control panel with live values
      this.panelRenderer.updateFromState(state);
      this.panelRenderer.renderToImageData(this.imageData, PANEL_Y_OFFSET, panelColor);

    } else {
      // Front / Aft view: playfield stars + PLAYER sprites
      this.playfield.setSignalColors(spaceColor, bright);
      this.playfield.clear();
      this.playfield.drawStars(state);
      this.playfield.renderToImageData(this.imageData, PF_Y_OFFSET);

      // Ships fly in front of the cross hairs, but not in the front view of a starbase sector
      // (asm lines 6022-6033 and 6165)
      const isOnTop = state.isStarbaseSector && state.viewMode === ViewMode.Front;
      if (!isOnTop) renderAttackComputer(state, this.imageData, PF_Y_OFFSET);
      this.playerRenderer.renderPlayers(state, this.imageData, PF_Y_OFFSET);
      if (isOnTop) renderAttackComputer(state, this.imageData, PF_Y_OFFSET);
      // God mode: where the Zylon ships out of sight are
      renderEnemyArrows(state, this.imageData, PF_Y_OFFSET, atariColorToRGB(ARROW_COLOR));

      // Normal control panel with live values
      this.panelRenderer.updateFromState(state);
      this.panelRenderer.renderToImageData(this.imageData, PANEL_Y_OFFSET, panelColor);
    }

    this.renderText(state, panelColor);
  }

  /** Render the text that every view has, and show the picture */
  private renderText(state: GameState, panelColor: number): void {
    // --- Outcome of a finished mission, over the stars ---
    if (state.missionResult) {
      const canContinue = state.endScreenFrames >= END_SCREEN_DELAY;
      renderEndScreen(state.missionResult, canContinue, this.imageData, PF_Y_OFFSET);
    }

    const isChartHelp = this.options.isHelpOpen && state.viewMode === ViewMode.GalacticChart;
    // Its keys find new places after it was away, but not after a pause
    if (!isChartHelp || this.options.switches !== this.helpSwitches) this.chartHelp.forget();
    this.helpSwitches = this.options.switches;
    if (isChartHelp) {
      this.chartHelp.render(this.imageData, state, this.options.hasGamepad);
    } else if (this.options.isHelpOpen) {
      renderHelp(this.imageData, state.isGameOver ? 'end' : 'mission', this.options.hasGamepad);
    }

    // --- Render title line (always, rows 0-15) ---
    const title = titleText(state);
    this.titleRenderer.renderToImageData(title, this.imageData, 0, panelColor);
    // ROM text cannot shrink: the marker gives way while a long phrase reaches its slots
    if (state.godMode && titleEndSlot(title) * 8 <= GOD_LEFT) drawGodMarker(this.imageData);

    // --- Put to canvas ---
    this.screen.ctx.putImageData(this.imageData, 0, 0);
    this.screen.showBuffer();
  }

  renderTitle(title: TitleScreen): void {
    this.chartHelp.forget();
    renderTitleScreen(this.imageData, title);
    if (this.options.isHelpOpen) renderHelp(this.imageData, 'title', this.options.hasGamepad);
    this.screen.ctx.putImageData(this.imageData, 0, 0);
    this.screen.showBuffer();
  }

  resize(): void {
    this.screen.resize();
  }
}
