import { GameState } from '../core/GameState';

/** Draws the game on the page. Renderers never change the state */
export interface Renderer {
  /** @param alpha Time since the last game step, from 0 (just done) to 1 (the next is due) */
  render(state: GameState, alpha: number): void;
  /** The window changed size */
  resize(): void;
}
