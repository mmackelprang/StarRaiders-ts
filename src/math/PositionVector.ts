/**
 * 3-byte position coordinate arithmetic: two's complement with a separate sign byte.
 *
 * Each coordinate is stored as 3 bytes:
 *   sign (1=positive, 0=negative) + hi byte + lo byte
 *
 * The mantissa (hi:lo) is a 16-bit two's complement value when sign=0 (negative).
 * When sign=1 (positive), mantissa is the unsigned magnitude.
 *
 * Range: -65536 .. +65535 KM
 *
 * Asm reference: lines 209-270.
 */

import { POS_SIGN_POS, POS_SIGN_NEG } from '../constants';

/** A single coordinate stored as 3 separate bytes */
export interface Coordinate {
  sign: number; // 0 or 1
  hi: number;   // 0..255
  lo: number;   // 0..255
}

/** Create a coordinate from a signed integer value */
export function coordFromSigned(value: number): Coordinate {
  if (value >= 0) {
    return {
      sign: POS_SIGN_POS,
      hi: (value >> 8) & 0xFF,
      lo: value & 0xFF,
    };
  }
  // Negative: sign=0, mantissa = two's complement of |value|
  const abs = -value;
  const twosComp = 0x10000 - abs;
  return {
    sign: POS_SIGN_NEG,
    hi: (twosComp >> 8) & 0xFF,
    lo: twosComp & 0xFF,
  };
}

/** Convert a coordinate back to a signed integer */
export function coordToSigned(c: Coordinate): number {
  if (c.sign === POS_SIGN_POS) {
    // Positive: value = hi:lo
    return ((c.hi << 8) | c.lo);
  }
  // Negative: mantissa is two's complement
  const mantissa = (c.hi << 8) | c.lo;
  if (mantissa === 0) return -65536;
  return -(0x10000 - mantissa);
}

/** Get absolute value of a coordinate as unsigned 16-bit */
export function coordAbsolute(c: Coordinate): number {
  if (c.sign === POS_SIGN_POS) {
    return (c.hi << 8) | c.lo;
  }
  const mantissa = (c.hi << 8) | c.lo;
  if (mantissa === 0) return 65536; // -65536
  return 0x10000 - mantissa;
}

/** Set coordinate to zero (positive zero) */
export function coordZero(): Coordinate {
  return { sign: POS_SIGN_POS, hi: 0, lo: 0 };
}

/** Set coordinate to a specific value (sign + hi + lo bytes) */
export function coordFromBytes(sign: number, hi: number, lo: number): Coordinate {
  return { sign: sign & 1, hi: hi & 0xFF, lo: lo & 0xFF };
}

/**
 * Signed coordinate addition: result = a + b.
 * Converts to signed integers, adds, converts back.
 * Clamps to the valid range -65536..+65535.
 */
export function coordAdd(a: Coordinate, b: Coordinate): Coordinate {
  const sum = coordToSigned(a) + coordToSigned(b);
  return coordFromSigned(Math.max(-65536, Math.min(65535, sum)));
}

/**
 * Signed coordinate subtraction: result = a - b.
 * Converts to signed integers, subtracts, converts back.
 * Clamps to the valid range -65536..+65535.
 */
export function coordSub(a: Coordinate, b: Coordinate): Coordinate {
  const diff = coordToSigned(a) - coordToSigned(b);
  return coordFromSigned(Math.max(-65536, Math.min(65535, diff)));
}

/**
 * Raw 24-bit byte-chain addition: result = a + b using 6502 ADC carry chain.
 * Used by ROTATE subroutine where exact byte-level overflow behavior matters.
 * Asm reference: lines 9337-9348.
 */
export function coordAddRaw(a: Coordinate, b: Coordinate): Coordinate {
  const aVal = (a.sign << 16) | (a.hi << 8) | a.lo;
  const bVal = (b.sign << 16) | (b.hi << 8) | b.lo;
  const sum = (aVal + bVal) & 0x1FFFF;
  return {
    sign: (sum >> 16) & 1,
    hi: (sum >> 8) & 0xFF,
    lo: sum & 0xFF,
  };
}

/**
 * Raw 24-bit byte-chain subtraction: result = a - b using 6502 SBC carry chain.
 * Used by ROTATE subroutine where exact byte-level overflow behavior matters.
 * Asm reference: lines 9352-9360.
 */
export function coordSubRaw(a: Coordinate, b: Coordinate): Coordinate {
  const aVal = (a.sign << 16) | (a.hi << 8) | a.lo;
  const bVal = (b.sign << 16) | (b.hi << 8) | b.lo;
  const diff = (aVal - bVal) & 0x1FFFF;
  return {
    sign: (diff >> 16) & 1,
    hi: (diff >> 8) & 0xFF,
    lo: diff & 0xFF,
  };
}

/**
 * Move a coordinate by a signed number of KM (signed 24-bit addition).
 * Asm reference: lines 3427-3436 and 3461-3469.
 *
 * PLAYER space objects do not wrap around at the edge of space: over- and
 * underflowing coordinates are held at +$FF** and -$FF** (asm lines 3480-3508).
 */
export function moveCoord(pos: Coordinate, delta: number, isPlayer: boolean): Coordinate {
  const sum = coordToSigned(pos) + delta;
  if (isPlayer && sum > 65535) return { sign: POS_SIGN_POS, hi: 0xFF, lo: sum & 0xFF };
  if (isPlayer && sum < -65536) return { sign: POS_SIGN_NEG, hi: 0x00, lo: sum & 0xFF };
  const raw = (sum + 0x10000) & 0x1FFFF; // Sign bit is 1 for positive coordinates
  return { sign: raw >> 16, hi: (raw >> 8) & 0xFF, lo: raw & 0xFF };
}
