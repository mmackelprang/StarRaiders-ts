/**
 * Which space object the instruments follow, where it is, and the view that shows it.
 *
 * Asm reference: lines 3855-3900, 4750, 6168 and 9790-9823.
 */

import { POS_SIGN_POS } from '../constants';
import { GameState } from '../core/GameState';
import { GameCommand, SubSystem, ViewMode } from '../types';
import { isComputerWorking } from './AttackComputer';
import { isEmptyTarget } from './Combat';

const STARBASE = 2;
const WARP_MARKER = 3;

/** Phase 23: choose the tracked PLAYER and note its position for the bearings */
export function updateTracking(state: GameState): void {
  if (state.warpState === 0x7F) state.plTracked = WARP_MARKER;
  else if (state.isStarbaseSector) state.plTracked = STARBASE;
  else if (isComputerWorking(state)) trackZylon(state);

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

/**
 * The tracking computer (T) presses F or A when the open one of these views does not show the
 * target (asm lines 3887-3900). Like all of phase 23 this needs a working attack computer.
 *
 * Differs from the ROM in one detail: there a destroyed ship, or one left behind by a warp (asm lines
 * 4969-4976), flies on unseen, and once it has passed us the view turns aft to nothing. Here it has no
 * position (see Homing.ts), so the view stays.
 */
export function viewKeyForTarget(state: GameState): GameCommand | null {
  const i = state.plTracked;
  if (!state.isTrackCompOn || !isComputerWorking(state) || !isTargetAlive(state, i)) return null;
  const isAhead = state.obj.zSign[i] === POS_SIGN_POS;
  if (state.viewMode === ViewMode.Front && !isAhead) return GameCommand.AftView;
  if (state.viewMode === ViewMode.Aft && isAhead) return GameCommand.FrontView;
  return null;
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
