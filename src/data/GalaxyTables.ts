/**
 * Galactic Chart and navigation tables — extracted from asm lines 11474-11501.
 */

/**
 * Vicinity mask — confines space object coordinates to sector bounds.
 * 8 entries indexed by a distance range.
 * Asm: VICINITYMASKTAB at line 11475.
 */
// prettier-ignore
export const VICINITYMASKTAB: readonly number[] = [
  0xFF, 0xFF, 0x3F, 0x0F, 0x3F, 0x7F, 0xFF, 0xFF,
];

/**
 * Movement probability per sector type (0=empty..4=4 Zylons).
 * Asm: MOVEPROBTAB at line 11485.
 */
// prettier-ignore
export const MOVEPROBTAB: readonly number[] = [
  0,   // Empty sector:    0%
  255, // 1 Zylon ship:  100%
  255, // 2 Zylon ships: 100%
  192, // 3 Zylon ships:  75%
  32,  // 4 Zylon ships:  13%
];

/**
 * Compass direction offsets for sector adjacency.
 * 9 entries: N, NW, W, SW, S, SE, E, NE, CENTER.
 * Values are signed offsets into the 128-sector (16×8) grid.
 * Asm: COMPASSOFFTAB at line 11492.
 */
// prettier-ignore
export const COMPASSOFFTAB: readonly number[] = [
  -16, // North
  -17, // Northwest
  -1,  // West
  15,  // Southwest
  16,  // South
  17,  // Southeast
  1,   // East
  -15, // Northeast
  0,   // Center (no move)
];

/**
 * Sector type display character codes.
 * Asm: SECTORTYPETAB at line 10787.
 */
// prettier-ignore
export const SECTORTYPETAB: readonly number[] = [
  0xCF, // Starbase
  0x04, // 4 Zylon ships
  0x03, // 3 Zylon ships
  0x02, // 1 or 2 Zylon ships
];

/**
 * Mask to limit veer-off velocity of Hyperwarp Target Marker.
 * Indexed by bits 7..6 of the warp energy (asm lines 7307-7313).
 * Asm: VEERMASKTAB at line 11193.
 */
import { NEG } from '../constants';
// prettier-ignore
export const VEERMASKTAB: readonly number[] = [
  NEG | 31,  // ±31  KM/H (unused / Novice)
  NEG | 63,  // ±63  KM/H Pilot
  NEG | 95,  // ±95  KM/H Warrior
  NEG | 127, // ±127 KM/H Commander
];

/**
 * Damage probability per mission level.
 * Asm: DAMAGEPROBTAB at line 11264.
 */
// prettier-ignore
export const DAMAGEPROBTAB: readonly number[] = [
  0,   // Novice:    0%
  80,  // Pilot:    31%
  180, // Warrior:  70%
  254, // Commander: 99%
];

/**
 * Horizontal PLAYER offsets for starbase left/right wings.
 * Asm: PLSTARBAOFFTAB at line 11199.
 */
// prettier-ignore
export const PLSTARBAOFFTAB: readonly number[] = [
  -8, 8, // ±8 Player/Missile pixels
];

/**
 * Initial x/y coords (high byte) for stars during hyperwarp.
 * 4 entries each.
 * Asm: WARPSTARXTAB/WARPSTARYTAB at lines 11661-11670.
 */
// prettier-ignore
export const WARPSTARXTAB: readonly number[] = [0x04, 0x04, 0x03, 0x02];
// prettier-ignore
export const WARPSTARYTAB: readonly number[] = [0x02, 0x03, 0x04, 0x04];
