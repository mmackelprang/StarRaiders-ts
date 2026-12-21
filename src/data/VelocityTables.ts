/**
 * Velocity, energy, and warp tables — extracted from asm lines 10497-10568.
 */

import { NEG } from '../constants';

/**
 * Speed key (0-9) → velocity in KM/H.
 * Asm: VELOCITYTAB at line 10497.
 */
// prettier-ignore
export const VELOCITYTAB: readonly number[] = [
  0, 1, 2, 4, 8, 16, 32, 64, 96, 112,
];

/**
 * Engine energy drain rate per game loop iteration (in energy subunits).
 * Indexed by speed key 0-9.
 * Asm: DRAINRATETAB at line 10532.
 */
// prettier-ignore
export const DRAINRATETAB: readonly number[] = [
  0, 4, 6, 8, 10, 12, 14, 30, 45, 60,
];

/**
 * Hyperwarp energy cost by distance (24 entries).
 * Values × 10 = displayed energy units consumed.
 * Asm: WARPENERGYTAB at line 10544.
 */
// prettier-ignore
export const WARPENERGYTAB: readonly number[] = [
  10, 13, 16, 20, 23, 50, 70, 80,
  90, 120, 125, 130, 135, 140, 155, 170,
  184, 200, 208, 216, 223, 232, 241, 250,
];

/**
 * Joystick direction → delta value.
 * Index: 0=centered, 1=right/up, 2=left/down, 3=centered.
 * Asm: STICKINCTAB at line 10570.
 */
// prettier-ignore
export const STICKINCTAB: readonly number[] = [
  0, 1, 0xFF, 0,  // 0xFF = -1 in unsigned byte
];

/**
 * Zylon velocity table — 16 entries covering +62 to -62 KM/H.
 * Asm: ZYLONVELTAB at line 11445.
 */
// prettier-ignore
export const ZYLONVELTAB: readonly number[] = [
  62, 30, 16, 8, 4, 2, 1, 0,
  0, NEG | 1, NEG | 2, NEG | 4, NEG | 8, NEG | 16, NEG | 30, NEG | 62,
];
