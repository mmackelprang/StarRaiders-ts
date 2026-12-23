/**
 * God mode — not in the ROM. A hidden mode for testing and for young players,
 * turned on and off by typing xxxxx, or on at startup with ?god in the address.
 */

import { GameState } from '../core/GameState';
import { BeepPattern } from '../types';
import { repairAllSubsystems } from './Damage';

/** Turn god mode on or off. Turning it on repairs the ship; either way it beeps */
export function toggleGod(state: GameState): void {
  state.godMode = !state.godMode;
  if (state.godMode) repairAllSubsystems(state);
  state.soundQueue.push({ type: 'beep', pattern: BeepPattern.Acknowledge });
}
