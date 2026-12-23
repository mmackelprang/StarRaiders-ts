/**
 * Star Raiders — TypeScript Port
 * Enums and type definitions derived from the original 6502 assembly source.
 */

/** View modes — matches VIEWMODETAB at asm line 10957 */
export const enum ViewMode {
  Front = 0x00,
  Aft = 0x01,
  LongRangeScan = 0x40,
  GalacticChart = 0x80,
}

/** Mission levels — variable MISSIONLEVEL ($62), asm line 363 */
export const enum MissionLevel {
  Novice = 0,
  Pilot = 1,
  Warrior = 2,
  Commander = 3,
}

/** Shape types — used for PLAYER object rendering, asm line 10977+ */
export const enum ShapeType {
  PhotonTorpedo = 0,
  ZylonFighter = 1,
  StarbaseRight = 2,
  StarbaseCenter = 3,
  StarbaseLeft = 4,
  TransferVessel = 5,
  Meteor = 6,
  ZylonCruiser = 7,
  ZylonBasestar = 8,
  HyperwarpMarker = 9,
}

/** Subsystem indices — DAMAGEPHRTAB ordering, asm line 11270 */
export const enum SubSystem {
  Photons = 0,
  Engines = 1,
  Shields = 2,
  Computer = 3,
  SectorScan = 4,
  SubSpaceRadio = 5,
}

/** Docking states — variable DOCKSTATE ($75), asm line 483 */
export const enum DockState {
  NotDocked = 0x00,
  TransferComplete = 0x01,
  ReturnTransferVessel = 0x81,
  OrbitEstablished = 0xFF,
}

/** Hit severity — variable HITBADNESS ($8A), asm line 648 */
export const enum HitBadness {
  NoHit = 0x00,
  ShieldsHit = 0x7F,
  Destroyed = 0xFF,
}

/** Galactic Chart sector contents */
export const enum SectorType {
  Empty = 0,
  Zylon1 = 1,
  Zylon2 = 2,
  Zylon3 = 3,
  Zylon4 = 4,
  Starbase = 5,
}

/** Beeper sound pattern indices */
export const enum BeepPattern {
  HyperwarpTransit = 0,
  RedAlert = 1,
  Acknowledge = 2,
  DamageReport = 3,
  StarbaseMessage = 4,
}

/** Noise sound pattern indices */
export const enum NoisePattern {
  TorpedoLaunched = 0,
  ShieldExplosion = 1,
  ZylonExplosion = 2,
}

/** Something that makes a sound. Game code puts these into GameState.soundQueue */
export type SoundEvent =
  | { type: 'beep'; pattern: BeepPattern }
  | { type: 'noise'; pattern: NoisePattern }
  /** The explosion is heard after as many game loops as the torpedo took; 0 = never (asm line 7007) */
  | { type: 'targetHit'; torpedoAge: number }
  | { type: 'shipDestroyed' };

/** Keyboard command actions — derived from KEYTAB, asm line 10508 */
export const enum GameCommand {
  Speed0 = 0,
  Speed1 = 1,
  Speed2 = 2,
  Speed3 = 3,
  Speed4 = 4,
  Speed5 = 5,
  Speed6 = 6,
  Speed7 = 7,
  Speed8 = 8,
  Speed9 = 9,
  FrontView = 10,
  AftView = 11,
  LongRangeScanView = 12,
  GalacticChartView = 13,
  Tracking = 14,
  Shields = 15,
  Computer = 16,
  Hyperwarp = 17,
  ManualTarget = 18,
  Pause = 19,
  AbortMission = 20,
  ToggleHelp = 21,
  /** A letter key that does nothing */
  Unknown = 22,
  ToggleGraphics = 23,
  /** Not in the ROM: the fifth X in a row turns god mode on or off (see GodMode.ts) */
  ToggleGod = 24,
  /** Not in the ROM: B in god mode clears the sector */
  ClearSector = 25,
}

/** Why a mission ended */
export type MissionEndReason = 'complete' | 'aborted' | 'destroyed' | 'energy';

/** Outcome of a finished mission, shown on the end screen */
export interface MissionResult {
  reason: MissionEndReason;
  rankName: string;
  classNumber: number;
  totalScore: number;
}

/** Hyperwarp phases */
export const enum HyperwarpPhase {
  Off = 0,
  Acceleration = 1,
  StarTrail = 2,
  Hyperspace = 3,
  Deceleration = 4,
}
