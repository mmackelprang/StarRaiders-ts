/**
 * Rank and scoring tables — extracted from asm lines 11203-11261.
 */

/**
 * Mission completion bonus by [outcome][missionLevel].
 * Outcomes: 0=complete, 1=aborted, 2=destroyed.
 * Asm: BONUSTAB at line 11203.
 */
// prettier-ignore
export const BONUSTAB: readonly (readonly number[])[] = [
  // Mission complete:   Novice, Pilot, Warrior, Commander
  [80, 76, 60, 111],
  // Mission aborted:    Novice, Pilot, Warrior, Commander
  [60, 60, 50, 100],
  // Starship destroyed: Novice, Pilot, Warrior, Commander
  [40, 50, 40, 90],
];

/**
 * Rank name phrase offset table — 19 entries indexed by score bracket.
 * Each value (with EOS=$80 stripped) is an offset into PHRASETAB.
 * Asm: RANKTAB at line 11219.
 */
// prettier-ignore
export const RANKTAB: readonly number[] = [
  0x29, // "GALACTIC COOK"
  0x2A, // "GARBAGE SCOW CAPTAIN"
  0x2A, // "GARBAGE SCOW CAPTAIN"
  0x2B, // "ROOKIE"
  0x2B, // "ROOKIE"
  0x2C, // "NOVICE"
  0x2C, // "NOVICE"
  0x2D, // "ENSIGN"
  0x2D, // "ENSIGN"
  0x2E, // "PILOT"
  0x2E, // "PILOT"
  0x2F, // "ACE"
  0x30, // "LIEUTENANT"
  0x31, // "WARRIOR"
  0x32, // "CAPTAIN"
  0x33, // "COMMANDER"
  0x33, // "COMMANDER"
  0x39, // "STAR COMMANDER"
  0x39, // "STAR COMMANDER"
];

/** Rank names for display (corresponding to RANKTAB indices) */
export const RANK_NAMES: readonly string[] = [
  'GALACTIC COOK',
  'GARBAGE SCOW CAPTAIN',
  'GARBAGE SCOW CAPTAIN',
  'ROOKIE',
  'ROOKIE',
  'NOVICE',
  'NOVICE',
  'ENSIGN',
  'ENSIGN',
  'PILOT',
  'PILOT',
  'ACE',
  'LIEUTENANT',
  'WARRIOR',
  'CAPTAIN',
  'COMMANDER',
  'COMMANDER',
  'STAR COMMANDER',
  'STAR COMMANDER',
];

/**
 * Class number table — 16 entries mapping score bracket to class 1-5.
 * Asm: CLASSTAB at line 11240.
 */
// prettier-ignore
export const CLASSTAB: readonly number[] = [
  5, 5, 5, 4, 4, 4, 4, 3, 3, 3, 2, 2, 2, 1, 1, 1,
];

/**
 * Mission level title phrase offsets.
 * Asm: MISSIONPHRTAB at line 11258.
 */
// prettier-ignore
export const MISSIONPHRTAB: readonly number[] = [
  0x4A, // "NOVICE MISSION"
  0x4C, // "PILOT MISSION"
  0x4E, // "WARRIOR MISSION"
  0x50, // "COMMANDER MISSION"
];
