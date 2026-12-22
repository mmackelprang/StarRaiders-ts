import { GameState } from '../../src/core/GameState';
import { checkCollisions } from '../../src/game/Combat';
import { notePicture } from '../../src/game/DrawnShapes';

/** Torpedoes sparkle, so even a full contact can miss in one step. Never in 40 */
export function hitSoon(state: GameState): number {
  for (let n = 0; n < 40; n++) {
    notePicture(state);
    const hit = checkCollisions(state);
    if (hit >= 0) return hit;
  }
  return -1;
}
