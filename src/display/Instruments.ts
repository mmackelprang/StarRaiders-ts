/**
 * What the instruments show, worked out once for every renderer.
 *
 * Asm reference: UPDPANEL and SHOWCOORD at lines 9790-9823 and 9941-10008.
 */

import { GameState } from '../core/GameState';
import { MAPTOBCD99 } from '../data/MapTo80';
import { Coordinate } from '../math/PositionVector';

export interface Instruments {
  /** Bearings of the tracked object: a sign and two digits */
  theta: string;
  phi: string;
  /** Distance of the tracked object: a sign and three digits, or infinity and two spaces */
  range: string;
  /** Number of the tracked object */
  target: string;
}

/** Read all instruments. Never changes the state */
export function readInstruments(state: GameState): Instruments {
  const { x, y, z } = state.trackedPosition;
  return {
    theta: bearing(x),
    phi: bearing(y),
    range: range(z),
    target: String(state.plTracked),
  };
}

const sign = (c: Coordinate) => (c.sign === 1 ? '+' : '-');
const magnitudeHi = (c: Coordinate) => (c.sign === 1 ? c.hi : c.hi ^ 0xFF);

/** Two digits for a byte. The ROM's table has infinity and a space at 255 (asm line 8590) */
export function twoDigits(value: number): string {
  if (value === 0xFF) return '∞ ';
  const bcd = MAPTOBCD99[value];
  return `${bcd >> 4}${bcd & 0x0F}`;
}

/** Bearings never show infinity (asm lines 9966-9968) */
function bearing(c: Coordinate): string {
  return sign(c) + twoDigits(Math.min(magnitudeHi(c), 0xFE));
}

function range(c: Coordinate): string {
  const hi = magnitudeHi(c);
  // The third digit comes from the low byte as it is, also of a negative number (asm lines 9810-9823)
  const third = hi === 0xFF ? ' ' : twoDigits(c.lo >> 4)[1];
  return sign(c) + twoDigits(hi) + third;
}
