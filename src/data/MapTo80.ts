/**
 * MAPTO80 lookup table — 256 entries mapping quotient → pixel offset (0..80).
 *
 * Generated at runtime in the original ROM (asm line 8464) by the algorithm:
 *   accumulator = 0
 *   for x = 0..255:
 *     result[x] = accumulator >> 8    (high byte before add)
 *     accumulator += 81
 *
 * This maps the 0..255 range into 0..80 linearly.
 * Used by PROJECTION to convert division quotient to pixel column/row.
 */

function generateMapTo80(): number[] {
  const table: number[] = new Array(256);
  let acc = 0; // 16-bit accumulator
  for (let x = 0; x < 256; x++) {
    table[x] = (acc >> 8) & 0xFF; // high byte before add
    acc = (acc + 81) & 0xFFFF;    // add 81, keep 16-bit
  }
  return table;
}

export const MAPTO80: readonly number[] = generateMapTo80();

/**
 * MAPTOBCD99 lookup table — 256 entries mapping byte → BCD 00..99.
 *
 * Generated at runtime in the original ROM (asm line 8474) using BCD addition.
 * Used for the THETA/PHI/RANGE readouts on the Control Panel Display.
 */
function generateMapToBCD99(): number[] {
  const table: number[] = new Array(256);
  let acc = 0; // 16-bit accumulator (high byte is BCD)
  for (let x = 0; x < 256; x++) {
    table[x] = (acc >> 8) & 0xFF; // high byte before add (BCD value)
    // Add 100 to low byte
    const lo = (acc & 0xFF) + 100;
    const carry = lo > 255 ? 1 : 0;
    // High byte is BCD — add carry in decimal mode
    let hi = (acc >> 8) & 0xFF;
    if (carry) {
      // BCD increment: add 1 in decimal mode
      let bcdLo = hi & 0x0F;
      let bcdHi = (hi >> 4) & 0x0F;
      bcdLo += 1;
      if (bcdLo > 9) {
        bcdLo = 0;
        bcdHi += 1;
      }
      if (bcdHi > 9) bcdHi = 0;
      hi = (bcdHi << 4) | bcdLo;
    }
    acc = (hi << 8) | (lo & 0xFF);
  }
  return table;
}

export const MAPTOBCD99: readonly number[] = generateMapToBCD99();
