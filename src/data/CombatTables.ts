/**
 * Combat tables — extracted from asm lines 11388-11460.
 */

import { NEG } from '../constants';
import { ShapeType } from '../types';

/**
 * Blip shape for Attack Computer Display (5 rows).
 * Asm: BLIPSHAPTAB at line 11388.
 */
// prettier-ignore
export const BLIPSHAPTAB: readonly number[] = [
  0x84, 0xB4, 0xFC, 0xB4, 0x84,
];

/**
 * Initial x-coordinate (high byte) of torpedo per barrel.
 * Index 0 = left barrel (-$FF00), index 1 = right barrel (+$0100).
 * Asm: BARRELXTAB at line 11395.
 */
// prettier-ignore
export const BARRELXTAB: readonly number[] = [
  0xFF, // Left barrel  = negative x
  0x01, // Right barrel = positive x
];

/**
 * Maximum z-coordinate (high byte) for torpedo hit detection.
 * 8 entries indexed by distance range.
 * Asm: HITMAXZTAB at line 11399.
 */
// prettier-ignore
export const HITMAXZTAB: readonly number[] = [
  0x0C, 0x0C, 0x0C, 0x0C, 0x0E, 0x0E, 0x0E, 0x20,
];

/**
 * Minimum z-coordinate (high byte) for torpedo hit detection.
 * 8 entries indexed by distance range.
 * Asm: HITMINZTAB at line 11409.
 */
// prettier-ignore
export const HITMINZTAB: readonly number[] = [
  0x00, 0x00, 0x00, 0x02, 0x04, 0x06, 0x08, 0x0C,
];

/**
 * Velocity of homing Zylon torpedo per mission level.
 * Asm: ZYLONHOMVELTAB at line 11419.
 */
// prettier-ignore
export const ZYLONHOMVELTAB: readonly number[] = [
  NEG | 1,   // Novice:    -1 KM/H
  NEG | 4,   // Pilot:     -4 KM/H
  NEG | 8,   // Warrior:   -8 KM/H
  NEG | 20,  // Commander: -20 KM/H
];

/**
 * Zylon shape type by sector population index.
 * Asm: ZYLONSHAPTAB at line 11425.
 */
// prettier-ignore
export const ZYLONSHAPTAB: readonly ShapeType[] = [
  ShapeType.ZylonBasestar,
  ShapeType.ZylonFighter,
  ShapeType.ZylonFighter,
  ShapeType.ZylonFighter,
  ShapeType.ZylonCruiser,
  ShapeType.ZylonCruiser,
  ShapeType.ZylonCruiser,
  ShapeType.ZylonFighter,
];

/**
 * Zylon flight patterns, one of them at random: 0 attacks. The number is also the velocity index
 * with which the pattern flies.
 * Asm: ZYLONFLPATTAB at line 11435.
 */
// prettier-ignore
export const ZYLONFLPATTAB: readonly number[] = [
  4, 4, 0, 0, 0, 1, 0, 0,
];

/**
 * Velocities of Zylon ships by velocity index.
 * Asm: ZYLONVELTAB at line 11445.
 */
// prettier-ignore
export const ZYLONVELTAB: readonly number[] = [
  62, 30, 16, 8, 4, 2, 1, 0,
  0, NEG | 1, NEG | 2, NEG | 4, NEG | 8, NEG | 16, NEG | 30, NEG | 62,
];

/**
 * Homing velocity of photon torpedoes by distance to target.
 * Asm: HOMVELTAB at line 11503.
 */
// prettier-ignore
export const HOMVELTAB: readonly number[] = [
  0, 8, 16, 24, 40, 48, 56, 64,
];
