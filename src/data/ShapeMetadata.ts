/**
 * Shape metadata tables — extracted from asm lines 11156-11178.
 *
 * Each shape type has 8 "cells" (distance-dependent LODs).
 * PLSHAPOFFTAB: byte offset into PLSHAP1TAB or PLSHAP2TAB
 * PLSHAPHEIGHTTAB: height in scan lines, minus 1 (see shapeLines)
 *
 * Shape types 0,3,5,6,9 use PLSHAP1TAB; types 1,2,4,7,8 use PLSHAP2TAB.
 */

/** Which shape table a given shape type indexes into: true = PLSHAP1TAB */
export const SHAPE_USES_TABLE1: readonly boolean[] = [
  true,  // 0: Photon torpedo
  false, // 1: Zylon fighter
  false, // 2: Starbase right
  true,  // 3: Starbase center
  false, // 4: Starbase left
  true,  // 5: Transfer vessel
  true,  // 6: Meteor
  false, // 7: Zylon cruiser
  false, // 8: Zylon basestar
  true,  // 9: Hyperwarp marker
];

/**
 * Shape offset table — 10 shape types × 8 cells each.
 * Byte offset into the appropriate shape table for each distance cell.
 * Asm: PLSHAPOFFTAB at line 11157.
 */
// prettier-ignore
export const PLSHAPOFFTAB: readonly (readonly number[])[] = [
  /* 0: Photon torpedo  */ [0x01, 0x11, 0x1F, 0x2B, 0x35, 0x3D, 0x75, 0x7A],
  /* 1: Zylon fighter   */ [0x01, 0x0D, 0x15, 0x1B, 0x21, 0x25, 0x29, 0x2B],
  /* 2: Starbase right  */ [0x2D, 0x38, 0x41, 0x36, 0x36, 0x00, 0x00, 0x00],
  /* 3: Starbase center */ [0x7E, 0x8E, 0x9D, 0xAA, 0xB4, 0xBC, 0x7B, 0x7A],
  /* 4: Starbase left   */ [0x47, 0x52, 0x5B, 0x50, 0x50, 0x00, 0x00, 0x00],
  /* 5: Transfer vessel */ [0x43, 0x53, 0x61, 0x6C, 0x75, 0x7A, 0x75, 0x7A],
  /* 6: Meteor          */ [0x01, 0x11, 0x1F, 0x2B, 0x35, 0x3D, 0x75, 0x7A],
  /* 7: Zylon cruiser   */ [0x61, 0x6A, 0x72, 0x79, 0x7F, 0x83, 0x29, 0x2B],
  /* 8: Zylon basestar  */ [0x86, 0x90, 0x9A, 0xA1, 0xA8, 0xAD, 0x29, 0x2B],
  /* 9: Hyperwarp marker*/ [0xC1, 0xC1, 0xC1, 0xC1, 0xC1, 0xC1, 0x75, 0xC1],
];

/**
 * Shape height table — 10 shape types × 8 cells.
 * Height in scan lines, minus 1, for each distance cell.
 * Asm: PLSHAPHEIGHTTAB at line 11169.
 */
// prettier-ignore
export const PLSHAPHEIGHTTAB: readonly (readonly number[])[] = [
  /* 0: Photon torpedo  */ [0x0F, 0x0D, 0x0B, 0x09, 0x07, 0x05, 0x01, 0x01],
  /* 1: Zylon fighter   */ [0x0B, 0x07, 0x05, 0x05, 0x03, 0x03, 0x01, 0x01],
  /* 2: Starbase right  */ [0x09, 0x08, 0x05, 0x02, 0x00, 0x00, 0x00, 0x00],
  /* 3: Starbase center */ [0x0F, 0x0E, 0x0C, 0x09, 0x07, 0x04, 0x02, 0x01],
  /* 4: Starbase left   */ [0x09, 0x08, 0x05, 0x02, 0x00, 0x00, 0x00, 0x00],
  /* 5: Transfer vessel */ [0x0F, 0x0D, 0x0A, 0x08, 0x04, 0x03, 0x01, 0x01],
  /* 6: Meteor          */ [0x0F, 0x0D, 0x0B, 0x09, 0x07, 0x05, 0x01, 0x01],
  /* 7: Zylon cruiser   */ [0x08, 0x07, 0x06, 0x05, 0x03, 0x02, 0x01, 0x01],
  /* 8: Zylon basestar  */ [0x09, 0x09, 0x06, 0x06, 0x04, 0x03, 0x01, 0x01],
  /* 9: Hyperwarp marker*/ [0x0B, 0x0B, 0x0B, 0x0B, 0x0B, 0x0B, 0x01, 0x0B],
];

/**
 * Scan lines of a shape cell. The ROM's copy loop ends with BPL (asm lines 3279-3290), so
 * it copies one byte more than the height table says. An invisible cell is one blank line.
 */
export function shapeLines(shapeType: number, cell: number): number {
  return PLSHAPHEIGHTTAB[shapeType][cell] + 1;
}

/**
 * PLAYER shape color table (upper nibble of color/brightness).
 * Asm: PLSHAPCOLORTAB at line 11513.
 */
// prettier-ignore
export const PLSHAPCOLORTAB: readonly number[] = [
  0x50, // 0: Photon torpedo    {PURPLE}
  0x00, // 1: Zylon fighter     {GRAY}
  0x20, // 2: Starbase right    {ORANGE}
  0x20, // 3: Starbase center   {ORANGE}
  0x20, // 4: Starbase left     {ORANGE}
  0x00, // 5: Transfer vessel   {GRAY}
  0xA0, // 6: Meteor            {GREEN}
  0x00, // 7: Zylon cruiser     {GRAY}
  0x00, // 8: Zylon basestar    {GRAY}
  0x9F, // 9: Hyperwarp marker  {SKY BLUE} (includes full brightness)
];

/**
 * PLAYER shape brightness table (lower nibble, 16 entries by distance).
 * Asm: PLSHAPBRITTAB at line 11525.
 */
// prettier-ignore
export const PLSHAPBRITTAB: readonly number[] = [
  0x0E, 0x0E, 0x0E, 0x0C, 0x0C, 0x0C, 0x0A, 0x0A,
  0x0A, 0x08, 0x08, 0x08, 0x06, 0x06, 0x04, 0x04,
];
