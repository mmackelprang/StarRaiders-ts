/**
 * Sound pattern tables — extracted from asm lines 11285-11386.
 */

/**
 * Noise sound patterns — 3 patterns × 10 bytes each.
 * Order of the bytes: NOISELIFE, NOISEFRQINC, NOISEAUDF2, NOISEAUDF1, NOISEAUDC3,
 *   NOISEAUDC2, NOISEEXPLTIM, NOISETORPTIM, AUDCTL, AUDF3. The comments of the ROM
 *   source swap the last two; the code at lines 6619-6622 reads them like this.
 * Asm: NOISEPATTAB at line 11299.
 */
// prettier-ignore
export const NOISEPATTAB: readonly (readonly number[])[] = [
  // PHOTON TORPEDO LAUNCHED
  [0x18, 0xFF, 0x02, 0x00, 0x8A, 0xA0, 0x00, 0x08, 0x50, 0x00],
  // SHIELD EXPLOSION
  [0x40, 0x40, 0x01, 0x03, 0x88, 0xAF, 0x08, 0x00, 0x50, 0x04],
  // ZYLON EXPLOSION
  [0x30, 0x40, 0x01, 0x03, 0x84, 0xA8, 0x04, 0x00, 0x50, 0x04],
];

/**
 * Beeper sound patterns — 5 patterns × 6 bytes each.
 * Order of the bytes: BEEPFRQSTART, BEEPPRIORITY, BEEPPAUSELIFE,
 *   BEEPTONELIFE, BEEPREPEAT, BEEPFRQIND.
 * Asm: BEEPPATTAB at line 11373.
 */
// prettier-ignore
export const BEEPPATTAB: readonly (readonly number[])[] = [
  // HYPERWARP TRANSIT
  [0x02, 0x02, 0x02, 0x03, 0x0C, 0x02],
  // RED ALERT
  [0x04, 0x03, 0xFF, 0x10, 0x07, 0x04],
  // ACKNOWLEDGE
  [0x07, 0x04, 0x02, 0x02, 0x00, 0x07],
  // DAMAGE REPORT
  [0x0B, 0x05, 0xFF, 0x20, 0x02, 0x0B],
  // MESSAGE FROM STARBASE
  [0x0E, 0x06, 0x08, 0x20, 0x00, 0x0E],
];

/**
 * Beeper frequency table — variable-length sequences terminated by $FF.
 * Asm: BEEPFRQTAB at line 11380.
 */
// prettier-ignore
export const BEEPFRQTAB: readonly number[] = [
  0x10, 0xFF,             // (unused)
  0x18, 0xFF,             // HYPERWARP TRANSIT
  0x40, 0x60, 0xFF,       // RED ALERT
  0x10, 0x10, 0x10, 0xFF, // ACKNOWLEDGE
  0x40, 0x20, 0xFF,       // DAMAGE REPORT
  0x48, 0x40, 0x51, 0xFF, // MESSAGE FROM STARBASE
];

/**
 * Torpedo launch noise volume envelope (8 entries, reversed order).
 * Asm: NOISETORPVOLTAB at line 11543.
 */
// prettier-ignore
export const NOISETORPVOLTAB: readonly number[] = [
  0x8A, 0x8F, 0x8D, 0x8B, 0x89, 0x87, 0x85, 0x83,
];

/**
 * Torpedo launch noise frequency table (8 entries, reversed order).
 * Asm: NOISETORPFRQTAB at line 11553.
 */
// prettier-ignore
export const NOISETORPFRQTAB: readonly number[] = [
  0x00, 0x04, 0x01, 0x04, 0x01, 0x04, 0x01, 0x04,
];
