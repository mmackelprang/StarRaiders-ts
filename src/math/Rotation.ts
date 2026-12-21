/**
 * Minsky rotation — the algorithm that creates the rotating star field.
 *
 * Asm reference: ROTATE subroutine at lines 9246-9360.
 *
 * The rotation uses the Minsky circle algorithm (HAKMEM Item 149):
 *   newX = X + Y / 64
 *   newY = Y - newX / 64
 *
 * The implementation works on the 3-byte sign+hi+lo position format.
 * TERM3 = TERM2 / 64 is computed as TERM2 / 256 * 4 (shift right 8, shift left 2).
 *
 * The SIGN toggles between calls to alternate addition/subtraction,
 * implementing the two complementary rotation expressions.
 */

import { Coordinate, coordAddRaw, coordSubRaw } from './PositionVector';
import { POS_SIGN_POS } from '../constants';
import { randomByte } from './FixedPoint';

/**
 * Compute TERM3 = TERM2 / 64, returning a Coordinate.
 *
 * The 6502 implementation (asm lines 9310-9329):
 *   1. Take sign of TERM2, extend to fill TERM3HI and TERM3SIGN
 *   2. TERM3LO = TERM2.hi (effectively TERM2 / 256)
 *   3. Inject random low bits via RANDOM register (asm line 9320-9322)
 *   4. Shift left twice (multiply by 4) → TERM2 / 256 * 4 = TERM2 / 64
 */
function computeTerm3(
  sign: number, hi: number, lo: number
): Coordinate {
  // Step 1-2: TERM3 = TERM2 / 256 (arithmetic shift)
  let term3Sign: number;
  let term3Hi: number;
  let term3Lo: number;

  // If TERM2 positive (sign==1), extend with 0; if negative (sign==0), extend with 0xFF
  if (sign === POS_SIGN_POS) {
    // sign XOR 1 == 0, BEQ taken, A=0
    term3Hi = 0x00;
    term3Sign = 0x00;
  } else {
    // sign XOR 1 == 1, not zero, A=$FF
    term3Hi = 0xFF;
    term3Sign = 0xFF;
  }
  term3Lo = hi; // TERM3LO = TERM2.hi (= TERM2 / 256)

  // Step 3: The "random hack" (asm lines 9320-9322)
  // LDA RANDOM; ORA #$BF; EOR ZPOSLO,X
  // This provides random low bits. We faithfully replicate this.
  const rnd = randomByte() | 0xBF; // ORA #$BF → sets B7,B5,B4,B3,B2,B1,B0
  let a = rnd ^ lo;                 // EOR with TERM2.lo

  // Step 4: ASL A; ROL TERM3LO; ROL TERM3HI (×2, twice = ×4)
  // First shift
  const carry1 = (a >> 7) & 1;
  a = (a << 1) & 0xFF;
  const carry2_in = (term3Lo >> 7) & 1;
  term3Lo = ((term3Lo << 1) | carry1) & 0xFF;
  // carry out of term3Hi is intentionally discarded (would propagate into sign byte)
  term3Hi = ((term3Hi << 1) | carry2_in) & 0xFF;

  // Second shift
  const carry4 = (a >> 7) & 1;
  // a = (a << 1) & 0xFF; // Not needed, A is discarded after this
  const carry5_in = (term3Lo >> 7) & 1;
  term3Lo = ((term3Lo << 1) | carry4) & 0xFF;
  term3Hi = ((term3Hi << 1) | carry5_in) & 0xFF;

  return {
    sign: term3Sign & 1,
    hi: term3Hi & 0xFF,
    lo: term3Lo & 0xFF,
  };
}

/**
 * Perform one Minsky rotation step.
 *
 * Computes: TERM1 = TERM1 ± (TERM2 / 64)
 * where the sign alternates via the joystickDelta toggle.
 *
 * @param term1 The coordinate to be updated (modified in place conceptually)
 * @param term2 The coordinate used to compute the rotation delta
 * @param joystickDelta Current sign toggle: 1=positive initial, 0xFF=negative initial
 * @returns [updatedTerm1, newJoystickDelta]
 */
export function rotate(
  term1: Coordinate,
  term2: Coordinate,
  joystickDelta: number,
): [Coordinate, number] {
  // Compute TERM3 = TERM2 / 64
  const term3 = computeTerm3(term2.sign, term2.hi, term2.lo);

  // Toggle SIGN: JOYSTICKDELTA = JOYSTICKDELTA XOR $FF
  joystickDelta = (joystickDelta ^ 0xFF) & 0xFF;

  // If SIGN (after toggle) is negative (B7 set = $80..$FF), subtract; else add
  let result: Coordinate;
  if (joystickDelta & 0x80) {
    // Subtract: TERM1 = TERM1 - TERM3
    result = coordSubRaw(term1, term3);
  } else {
    // Add: TERM1 = TERM1 + TERM3
    result = coordAddRaw(term1, term3);
  }

  return [result, joystickDelta];
}
