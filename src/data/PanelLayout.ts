/**
 * Control Panel and Galactic Chart panel text layouts.
 * Extracted from asm lines 10672-10784.
 *
 * These define the initial text content of the HUD panels using
 * custom character set indices and color modifier bits.
 */

import { CCS, CCS_COL1, CCS_COL2, CCS_COL3 } from './CharacterSet';

const C = CCS;

/**
 * Control Panel Display text — 2 rows × 20 characters.
 * Row 1: "V:00 K:00 E:9999 T:0"
 * Row 2: " θ:-00 φ:-00 R:-000 "
 * Values use CCS indices + color modifier bits.
 * Asm: PANELTXTTAB at line 10676.
 */
// prettier-ignore
export const PANELTXTTAB: readonly number[] = [
  // Row 1
  C.V, C.COLON, C['0'], C['0'], C.SPC,
  CCS_COL1 | C.K, CCS_COL1 | C.COLON, CCS_COL1 | C['0'], CCS_COL1 | C['0'], C.SPC,
  CCS_COL2 | C.E, CCS_COL2 | C.COLON, CCS_COL2 | C['9'], CCS_COL2 | C['9'], CCS_COL2 | C['9'], CCS_COL2 | C['9'], C.SPC,
  C.T, C.COLON, C['0'],
  // Row 2
  C.SPC, C.THETA, C.COLON, C.MINUS, C['0'], C['0'], C.SPC,
  CCS_COL1 | C.PHI, CCS_COL1 | C.COLON, C.MINUS, C['0'], C['0'], C.SPC,
  CCS_COL2 | C.R, CCS_COL2 | C.COLON, C.MINUS, C['0'], C['0'], C['0'], C.SPC,
];

/**
 * Galactic Chart Panel Display text — 3 rows × 20 characters.
 * Row 1: "WARP ENERGY:   0    " (ROM charset)
 * Row 2: "TARGETS:  DC:PESCLR " (mixed ROM + color)
 * Row 3: "STAR DATE:00.00     " (COL3 + ROM)
 *
 * ROM charset indices use standard Atari internal codes.
 * Asm: GCTXTTAB at line 10723.
 */

/** ROM character set internal codes (Atari ANTIC internal → ASCII = code + 0x20) */
const ROM = {
  SPC: 0x00,
  A: 0x21, B: 0x22, C: 0x23, D: 0x24, E: 0x25,
  F: 0x26, G: 0x27, H: 0x28, I: 0x29, J: 0x2A,
  K: 0x2B, L: 0x2C, M: 0x2D, N: 0x2E, O: 0x2F,
  P: 0x30, Q: 0x31, R: 0x32, S: 0x33, T: 0x34,
  U: 0x35, V: 0x36, W: 0x37, X: 0x38, Y: 0x39,
  Z: 0x3A, COLON: 0x1A, DOT: 0x0E,
  '0': 0x10, '1': 0x11, '2': 0x12, '3': 0x13,
  '4': 0x14, '5': 0x15, '6': 0x16, '7': 0x17,
  '8': 0x18, '9': 0x19,
} as const;

export { ROM };

// prettier-ignore
export const GCTXTTAB: readonly number[] = [
  // Row 1: "WARP ENERGY:   0    "
  ROM.W, ROM.A, ROM.R, ROM.P, ROM.SPC,
  ROM.E, ROM.N, ROM.E, ROM.R, ROM.G, ROM.Y, ROM.COLON,
  ROM.SPC, ROM.SPC, ROM.SPC, ROM['0'], ROM.SPC, ROM.SPC, ROM.SPC, ROM.SPC,
  // Row 2: "TARGETS:  DC:PESCLR "
  CCS_COL2 | ROM.T, CCS_COL2 | ROM.A, CCS_COL2 | ROM.R, CCS_COL2 | ROM.G,
  CCS_COL2 | ROM.E, CCS_COL2 | ROM.T, CCS_COL2 | ROM.S, CCS_COL2 | ROM.COLON,
  ROM.SPC, ROM.SPC,
  ROM.D, ROM.C, ROM.COLON, ROM.P, ROM.E, ROM.S, ROM.C, ROM.L, ROM.R, ROM.SPC,
  // Row 3: "STAR DATE:00.00     "
  CCS_COL3 | ROM.S, CCS_COL3 | ROM.T, CCS_COL3 | ROM.A, CCS_COL3 | ROM.R,
  ROM.SPC,
  CCS_COL3 | ROM.D, CCS_COL3 | ROM.A, CCS_COL3 | ROM.T, CCS_COL3 | ROM.E, CCS_COL3 | ROM.COLON,
  CCS_COL3 | ROM['0'], CCS_COL3 | ROM['0'], CCS_COL3 | ROM.DOT,
  CCS_COL3 | ROM['0'], CCS_COL3 | ROM['0'],
  ROM.SPC, ROM.SPC, ROM.SPC, ROM.SPC, ROM.SPC,
];

/**
 * Sector character codes for the Galactic Chart display.
 * Maps sector type → character code for the custom charset.
 * Asm: SECTORCHARTAB at line 11185.
 */
// prettier-ignore
export const SECTORCHARTAB: readonly number[] = [
  C.BORDERSW,  // Empty sector
  C['2ZYLONS'],// 1 Zylon ship
  C['2ZYLONS'],// 2 Zylon ships
  C['3ZYLONS'],// 3 Zylon ships
  C['4ZYLONS'],// 4 Zylon ships
  C.STARBASE,  // Starbase
];
