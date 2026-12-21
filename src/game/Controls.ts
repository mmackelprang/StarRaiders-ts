/**
 * Keyboard commands with rules of their own: speed keys and shields.
 *
 * Asm reference: KEYBOARD at lines 7170-7340.
 */

import { GameState } from '../core/GameState';
import { DRAINRATETAB, VELOCITYTAB } from '../data/VelocityTables';
import { randomByte } from '../math/FixedPoint';
import { SubSystem } from '../types';
import { abortHyperwarp } from './Hyperwarp';

/** Color of shields that are up (asm line 8811) */
export const SHIELDS_COLOR = 0xA0;

/** Highest speed key that has full effect with destroyed engines */
const MAX_SPEED_KEY_DESTROYED = 5;

/**
 * Handle a speed key, 0..9. During hyperwarp it only aborts the warp.
 *
 * The limit applies to destroyed engines only: BIT/BVC at asm lines 7202-7203 test
 * the bit that DAMAGE sets for a destroyed subsystem (asm lines 6790 and 6810),
 * although the comments there speak of damaged engines.
 */
export function setSpeed(state: GameState, key: number): void {
  if (state.warpState !== 0) {
    abortHyperwarp(state);
    return;
  }
  const isDestroyed = state.subsystemDamage[SubSystem.Engines] >= 2;
  const effectiveKey = isDestroyed ? Math.min(key, MAX_SPEED_KEY_DESTROYED) : key;
  state.newVelocity = VELOCITYTAB[effectiveKey];
  state.drainEngines = DRAINRATETAB[effectiveKey];
}

/**
 * Switch shields on or off. Destroyed shields use energy but give no protection
 * (asm lines 7239-7245 and 8808-8825).
 */
export function toggleShields(state: GameState): void {
  if (state.drainShields === 0) {
    state.drainShields = 8;
    state.newTitlePhrase = 0x07; // "SHIELDS ON"
  } else {
    state.drainShields = 0;
    state.newTitlePhrase = 0x09; // "SHIELDS OFF"
  }
  updateShieldsColor(state);
}

/**
 * Every 4 game loops damaged shields fail with a probability of 22%, until the next
 * try (asm lines 8803-8825).
 */
export function flickerShields(state: GameState): void {
  if ((state.count8 & 3) !== 0) return;
  updateShieldsColor(state);
  const isDamaged = state.subsystemDamage[SubSystem.Shields] === 1;
  if (state.shieldsColor !== 0 && isDamaged && randomByte() >= 200) state.shieldsColor = 0;
}

/** Shields protect our ship while their color is not black */
export function updateShieldsColor(state: GameState): void {
  const isUp = state.drainShields !== 0 && state.subsystemDamage[SubSystem.Shields] < 2;
  state.shieldsColor = isUp ? SHIELDS_COLOR : 0;
}
