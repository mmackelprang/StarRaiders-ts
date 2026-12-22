import { GameState } from '../core/GameState';
import { TitleScreen } from './TitleScreen';

/** Draws a whole picture on the page. Never changes the state */
export interface Renderer {
  /** @param alpha Time since the last game step, 0 to 1 of a step */
  render(state: GameState, alpha: number): void;
  renderTitle(title: TitleScreen): void;
  /** Fit the picture to the window. The next picture is drawn at once after that */
  resize(): void;
}
