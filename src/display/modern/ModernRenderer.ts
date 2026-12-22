/**
 * Modern graphics. So far only the front and aft space view is modern: the other views and all
 * text are the classic ones, at the same size and place.
 */

import { GameState } from '../../core/GameState';
import { PF_WIDTH, PF_Y_OFFSET, PIXEL_ASPECT, SCREEN_HEIGHT } from '../../constants';
import { CompositeRenderer } from '../CompositeRenderer';
import { Renderer } from '../Renderer';
import { ScreenGeometry } from '../ScreenGeometry';
import { ViewMode } from '../../types';
import { Motion } from './Motion';
import { SpaceView } from './SpaceView';

export class ModernRenderer implements Renderer {
  private readonly spaceView: SpaceView;

  constructor(
    private readonly screen: ScreenGeometry,
    private readonly classic: CompositeRenderer,
    motion: Motion,
  ) {
    this.spaceView = new SpaceView(motion);
  }

  render(state: GameState, alpha: number): void {
    if (state.viewMode !== ViewMode.Front && state.viewMode !== ViewMode.Aft) {
      this.classic.render(state);
      return;
    }

    const { pageCtx } = this.screen;
    // Rounded to whole pixels, the sides of the canvas differ a little in scale
    const scaleX = pageCtx.canvas.width / (PF_WIDTH * PIXEL_ASPECT);
    const scaleY = pageCtx.canvas.height / SCREEN_HEIGHT;
    pageCtx.setTransform(scaleX, 0, 0, scaleY, 0, PF_Y_OFFSET * scaleY);
    this.spaceView.draw(pageCtx, state, alpha, this.classic.signals(state));
    this.classic.renderAroundSpaceView(state);
  }

  resize(): void {
    this.screen.resize();
  }
}
