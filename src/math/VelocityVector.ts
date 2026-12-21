/**
 * Velocity vector operations.
 *
 * Each velocity component is an 8-bit sign-magnitude value:
 *   B7 = sign (0=positive, 1=negative)
 *   B6..B0 = magnitude (0..127)
 *
 * Range: -127..+127 KM/H
 * Asm reference: lines 290-341.
 */

import { velToSigned, signedToVel, velMag, velSign } from './FixedPoint';

export { velToSigned, signedToVel, velMag, velSign };

/** Clamp a signed velocity to -127..+127 and encode as sign-magnitude byte */
export function clampVel(signed: number): number {
  if (signed > 127) signed = 127;
  if (signed < -127) signed = -127;
  return signedToVel(signed);
}

/** Add a delta to a sign-magnitude velocity, returning clamped result */
export function addVel(vel: number, delta: number): number {
  return clampVel(velToSigned(vel) + delta);
}

/** Check if velocity is zero */
export function isVelZero(vel: number): boolean {
  return velMag(vel) === 0;
}

/** Negate a velocity */
export function negateVel(vel: number): number {
  return vel ^ 0x80;
}
