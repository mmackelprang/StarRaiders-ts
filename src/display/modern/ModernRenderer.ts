/**
 * Modern graphics. So far only the front and aft space view is modern: the other views and all
 * text are the classic ones, at the same size and place.
 */

import { GameState } from '../../core/GameState';
import { PF_Y_OFFSET } from '../../constants';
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

    const { pageCtx, pixelsPerLine } = this.screen;
    pageCtx.setTransform(pixelsPerLine, 0, 0, pixelsPerLine, 0, PF_Y_OFFSET * pixelsPerLine);
    this.spaceView.draw(pageCtx, state, alpha);
    this.classic.renderAroundSpaceView(state);
  }

  resize(): void {
    this.screen.resize();
  }
}
