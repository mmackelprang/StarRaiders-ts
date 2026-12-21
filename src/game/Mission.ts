/**
 * End of a mission.
 *
 * Asm reference: GAMEOVER and GAMEOVER2 at lines 7434-7493.
 */

import { GameState } from '../core/GameState';
import { MissionEndReason } from '../types';

/** End the mission. The only code that sets isGameOver. */
export function endMission(state: GameState, _reason: MissionEndReason): void {
  if (state.isGameOver) return;
  state.isGameOver = true;
  state.isDemoMode = true;
}
