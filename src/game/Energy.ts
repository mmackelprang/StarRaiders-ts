/**
 * Energy consumption.
 *
 * Asm reference: DECENERGY at lines 9861-9897.
 */

import { GameState } from '../core/GameState';
import { endMission } from './Mission';

/**
 * Subtract 1, 10 or 100 energy units (BCD). Below zero the mission is over.
 * Steps of 1 and 10 also cost a point whenever the hundreds digit changes.
 */
export function subtractEnergy(state: GameState, amount: 1 | 10 | 100): void {
  if (state.isDemoMode || state.godMode) return;

  const before = (state.energyHi >> 4) * 1000 + (state.energyHi & 0xF) * 100 +
                 (state.energyLo >> 4) * 10 + (state.energyLo & 0xF);
  const after = before - amount;

  if (amount !== 100 && Math.floor(after / 100) !== Math.floor(before / 100)) state.score--;

  if (after < 0) {
    state.energyHi = 0;
    state.energyLo = 0;
    endMission(state, 'energy');
    return;
  }
  state.energyHi = (Math.floor(after / 1000) << 4) | (Math.floor(after / 100) % 10);
  state.energyLo = (Math.floor(after / 10) % 10 << 4) | (after % 10);
}
