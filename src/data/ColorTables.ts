/**
 * PLAYFIELD color tables — extracted from asm lines 11462-11494.
 */

/**
 * PLAYFIELD colors: 5 normal + 5 DLI (during display list interrupt).
 * Order: PF0COLOR, PF1COLOR, PF2COLOR, PF3COLOR, BGRCOLOR,
 *        PF0COLORDLI, PF1COLORDLI, PF2COLORDLI, PF3COLORDLI, BGRCOLORDLI
 * Asm: PFCOLORTAB at line 11463.
 */
// prettier-ignore
export const PFCOLORTAB: readonly number[] = [
  0xA6, // PF0COLOR    = {GREEN}
  0xAA, // PF1COLOR    = {LIGHT GREEN}
  0xAF, // PF2COLOR    = {VERY LIGHT GREEN}
  0x00, // PF3COLOR    = {BLACK}
  0x00, // BGRCOLOR    = {BLACK}
  0xB8, // PF0COLORDLI = {LIGHT MINT}
  0x5A, // PF1COLORDLI = {MEDIUM PINK}
  0xFC, // PF2COLORDLI = {LIGHT ORANGE}
  0x5E, // PF3COLORDLI = {LIGHT PINK}
  0x90, // BGRCOLORDLI = {DARK BLUE}
];

/**
 * 4-pixel color byte patterns — 32 entries for brightness-based
 * PLAYFIELD object rendering (stars/fragments).
 * Brightness decreases from top (COLOR3=brightest) to bottom (COLOR1=dimmest).
 * Asm: FOURCOLORPIXEL at line 10457.
 */
// prettier-ignore
export const FOURCOLORPIXEL: readonly number[] = [
  0xFF, 0xFF, 0xFF, 0xFF, // All COLOR3
  0xAA, 0xFF, 0xAA, 0xFF, // Mix COLOR2/COLOR3
  0xAA, 0xAA, 0xAA, 0xFF, // Mostly COLOR2
  0xAA, 0xAA, 0xAA, 0xAA, // All COLOR2
  0xAA, 0xAA, 0xAA, 0x55, // Mix COLOR2/COLOR1
  0x55, 0xAA, 0x55, 0xAA, // Mix COLOR1/COLOR2
  0x55, 0x55, 0x55, 0xAA, // Mostly COLOR1
  0x55, 0x55, 0x55, 0x55, // All COLOR1
];

/**
 * Pixel mask for extracting a single pixel from a PLAYFIELD byte.
 * Each byte holds 4 pixels at 2 bits each (GR7 mode).
 * Asm: PIXELMASKTAB at line 10491.
 */
// prettier-ignore
export const PIXELMASKTAB: readonly number[] = [
  0xC0, // Pixel 0: ##......
  0x30, // Pixel 1: ..##....
  0x0C, // Pixel 2: ....##..
  0x03, // Pixel 3: ......##
];
