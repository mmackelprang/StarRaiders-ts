import { GameState } from '../core/GameState';
import { TitleScreen } from './TitleScreen';

/** Draws a whole picture on the page. Never changes the state */
export interface Renderer {
  /**
   * @param progress How much of the present game step has passed, 0 to 1. Steps differ in length
   * @param time Time in frames of 1/60 second, with decimals. It goes on while the game is paused
   */
  render(state: GameState, progress: number, time: number): void;
  renderTitle(title: TitleScreen): void;
  /** Fit the picture to the window. The next picture is drawn at once after that */
  resize(): void;
}
