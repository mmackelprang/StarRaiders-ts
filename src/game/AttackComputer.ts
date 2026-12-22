/**
 * Attack Computer: where its blip is, and whether the tracked object is locked on.
 *
 * Asm reference: UPDATTCOMP at lines 4428-4582, DRAWLINES at line 4208, and the lock-on part
 * of TRIGGER at lines 6514-6527. At full lock-on torpedoes follow their target (Homing.ts), and
 * a second one follows the first (Combat.ts).
 */

import { GameState } from '../core/GameState';
import { REDRAW_WORK } from '../core/Pace';
import { BLIPSHAPTAB } from '../data/DrawLines';
import { SubSystem, ViewMode } from '../types';
import { isTargetAlive } from './Tracking';

/** The blip is drawn in cycles 0..4, one row each, and stands still until this one */
const LAST_CYCLE = 10;
/** Lock-on checks that are skipped after a shot without full lock-on (asm line 6521) */
const LOCK_ON_PAUSE = 12;

/** Bits of lockOnMarkers */
export const LOCK_ON = { x: 1, y: 2, z: 4 } as const;

export const isComputerWorking = (state: GameState): boolean =>
  state.drainAttComp !== 0 && state.subsystemDamage[SubSystem.Computer] < 2;

/** All three markers are lit: ISINLOCKON */
export const isLockedOn = (state: GameState): boolean => (state.lockOnMarkers & LOCK_ON.z) !== 0;

/** UPDSCREEN: draw the view anew, with an empty display. After a change of view, and the keys T, S and C */
export function clearAttackComputer(state: GameState): void {
  state.work += REDRAW_WORK;
  state.blipCycle = BLIPSHAPTAB.length;
  state.blipRowsShown = 0;
  state.lockOnMarkers = 0;
}

/** Phase 23. Call before the tracking computer picks its target, as in the ROM */
export function updateAttackComputer(state: GameState): void {
  // The ROM keeps the last picture of a destroyed computer, and with it the lock-on. Here
  // nothing is shown any more, so there is no lock-on either
  if (state.subsystemDamage[SubSystem.Computer] >= 2) state.lockOnMarkers = 0;
  if (state.viewMode !== ViewMode.Front || !isComputerWorking(state)) return;

  if (state.blipCycle < LAST_CYCLE) {
    if (state.blipCycle < BLIPSHAPTAB.length) {
      state.blipRow++;
      state.blipRowsShown++;
    }
    state.blipCycle++;
    return;
  }

  if (isTargetAlive(state, state.plTracked)) {
    placeBlip(state);
    state.blipCycle = 0;
  }
  state.blipRowsShown = 0;
  state.lockOnMarkers = lockOnMarkers(state);
}

/** Top left corner of the blip, limited to the display (asm lines 4465-4498) */
function placeBlip(state: GameState): void {
  const { xSign, xHi, ySign, yHi } = state.obj;
  const i = state.plTracked;
  const signed = (sign: number, hi: number) => (sign === 1 ? hi : hi - 256);
  state.blipColumn = 131 + Math.max(-11, Math.min(11, signed(xSign[i], xHi[i])));
  // Upwards on the display. ~y as in the ROM, so one row higher than -y
  state.blipRow = 77 + Math.max(-6, Math.min(4, -1 - signed(ySign[i], yHi[i])));
}

/** Each marker needs the one before it (asm lines 4545-4581) */
function lockOnMarkers(state: GameState): number {
  if (state.lockOnLife > 0 && --state.lockOnLife > 0) return 0;
  if (state.blipColumn < 129 || state.blipColumn > 132) return 0;
  if (state.blipRow < 75 || state.blipRow > 78) return LOCK_ON.x;
  if (state.obj.zHi[state.plTracked] >= 12) return LOCK_ON.x | LOCK_ON.y;
  return LOCK_ON.x | LOCK_ON.y | LOCK_ON.z;
}

/** A shot without full lock-on puts the markers out for a while (asm lines 6514-6527) */
export function noteShot(state: GameState): void {
  state.lockOnLife = isLockedOn(state) ? 0 : LOCK_ON_PAUSE;
}
