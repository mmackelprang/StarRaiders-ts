/**
 * 3D→2D projection via 8-iteration binary division.
 *
 * Asm reference: PROJECTION subroutine at lines 5125-5180.
 *
 * Computes: pixel_offset = MAPTO80[abs(x_or_y) * 128 / abs(z)]
 *
 * The division is performed as 8 iterations of shift-and-subtract,
 * yielding a quotient in 0..255. This quotient indexes into MAPTO80
 * to produce a pixel column (or row) in 0..80.
 *
 * Returns 255 on overflow or division by zero.
 */

import { MAPTO80 } from '../data/MapTo80';
import { ViewMode } from '../types';

/**
 * Project a coordinate onto the screen.
 *
 * @param dividendHi High byte of absolute x or y coordinate
 * @param dividendLo Low byte of absolute x or y coordinate
 * @param zHi High byte of z coordinate
 * @param zLo Low byte of z coordinate
 * @param zSign Sign of z coordinate (1=positive, 0=negative)
 * @param viewMode Current view (Front or Aft)
 * @returns Pixel offset from center (0..80), or 255 on error
 */
export function projection(
  dividendHi: number,
  dividendLo: number,
  zHi: number,
  zLo: number,
  _zSign: number,
  viewMode: ViewMode,
): number {
  // DIVIDEND = abs(x or y coordinate) / 2
  // (division by 2 to make B15 = 0, preventing overflow)
  let divHi = dividendHi;
  let divLo = dividendLo;
  // LSR DIVIDEND+1; ROR DIVIDEND (16-bit shift right)
  const carry0 = divHi & 1;
  divHi = (divHi >> 1) & 0xFF;
  divLo = ((carry0 << 7) | (divLo >> 1)) & 0xFF;

  // Check for division by zero: if z = 0, return error
  if (zHi === 0 && zLo === 0) {
    return 255;
  }

  // DIVISOR = z / 2 (accounting for view direction)
  let divisorHi: number;
  let divisorLo: number;

  if (viewMode === ViewMode.Front) {
    // Front view: DIVISOR = z / 2
    divisorHi = (zHi >> 1) & 0xFF;
    divisorLo = (((zHi & 1) << 7) | (zLo >> 1)) & 0xFF;
  } else {
    // Aft view: DIVISOR = (-z) / 2
    // SEC; LDA #0; SBC ZPOSLO; ... LDA #0; SBC ZPOSHI; LSR; ROR
    let negLo = (0 - zLo) & 0xFF;
    const borrow = zLo > 0 ? 1 : 0;
    let negHi = (0 - zHi - borrow) & 0xFF;
    divisorHi = (negHi >> 1) & 0xFF;
    divisorLo = (((negHi & 1) << 7) | (negLo >> 1)) & 0xFF;
  }

  // 8-iteration binary division: QUOTIENT = DIVIDEND / DIVISOR * 128
  let quotient = 0;
  let loopCnt = 7;

  while (loopCnt >= 0) {
    // ASL QUOTIENT
    quotient = (quotient << 1) & 0xFF;

    // SEC; LDA DIVIDEND; SBC DIVISOR (16-bit)
    let tempLo = divLo - divisorLo;
    let borrow = tempLo < 0 ? 1 : 0;
    tempLo &= 0xFF;
    let tempHi = divHi - divisorHi - borrow;

    if (tempHi >= 0) {
      // Subtraction succeeded: DIVIDEND = result, increment quotient
      divHi = tempHi & 0xFF;
      divLo = tempLo;
      quotient = (quotient + 1) & 0xFF;
    }

    // ASL DIVIDEND; ROL DIVIDEND+1
    const carry = (divLo >> 7) & 1;
    divLo = (divLo << 1) & 0xFF;
    const newDivHi = (divHi << 1) | carry;

    // BCC check — if carry out of bit 8, dividend overflow
    if (newDivHi > 0xFF) {
      return 255; // Overflow
    }
    divHi = newDivHi & 0xFF;

    loopCnt--;
  }

  // Look up pixel offset from MAPTO80 table
  return MAPTO80[quotient];
}
