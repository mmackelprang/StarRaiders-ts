/**
 * Which space object the instruments follow, and where it is.
 *
 * Asm reference: lines 3855-3885, 4750, 6168 and 9790-9823.
 *
 * The T key only changes the letter in front of the target number: switching the view to
 * follow the target (asm lines 3887-3900) is left out on purpose.
 */

import { GameState } from '../core/GameState';
import { SubSystem } from '../types';
import { isEmptyTarget } from './Combat';

const STARBASE = 2;
const WARP_MARKER = 3;

/** Phase 23: choose the tracked PLAYER and note its position for the bearings */
export function updateTracking(state: GameState): void {
  if (state.warpState === 0x7F) state.plTracked = WARP_MARKER;
  else if (state.isStarbaseSector) state.plTracked = STARBASE;
  else if (state.drainAttComp !== 0 && state.subsystemDamage[SubSystem.Computer] < 2) trackZylon(state);

  // A damaged computer freezes the bearings (BMI at asm lines 9793, 9803 and 9813)
  const i = state.plTracked;
  if (state.subsystemDamage[SubSystem.Computer] === 0 && isTargetAlive(state, i)) {
    state.trackedPosition = { x: state.getX(i), y: state.getY(i), z: state.getZ(i) };
  }
}

function trackZylon(state: GameState): void {
  let i = state.plTracked;
  if (state.newAttacker >= 0) {
    // The ship that fired last is tracked once. After that M can choose the other one
    i = state.newAttacker;
    state.newAttacker = -1;
  }
  if (isTargetAlive(state, i)) state.plTracked = i;
  else if (isTargetAlive(state, i ^ 1)) state.plTracked = i ^ 1;
}

/** Manual target selector, the M key (asm lines 7324-7327) */
export function switchTarget(state: GameState): void {
  state.plTracked = (state.plTracked ^ 1) & 1;
}

/** True if a PLAYER is in use: PLxLIFE of the ROM */
export function isTargetAlive(state: GameState, i: number): boolean {
  if (i < 3) return !isEmptyTarget(state, i);
  return state.torpedoLife[i - 3] > 0 || (i === WARP_MARKER && state.warpState === 0x7F);
}
