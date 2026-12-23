/**
 * Central mutable game state — mirrors zero-page variables ($62-$E3).
 *
 * All game state lives here. Renderers read from this (no side-effects).
 * The game loop updates this each frame.
 *
 * Asm reference: Memory Map at lines 360-700+.
 */

import {
  MissionLevel, MissionResult, SectorType, ViewMode, DockState, HitBadness, SoundEvent,
} from '../types';
import {
  MAX_SPACE_OBJECTS, GC_COLUMNS, GC_SECTORS, NUMSPCOBJ_NORM,
  TORPEDO_LINES, ZYLON_TIMER_INIT,
} from '../constants';
import { Coordinate, coordFromSigned } from '../math/PositionVector';
import { randomByte } from '../math/FixedPoint';

/** Space object position and velocity arrays (49 objects each) */
export interface SpaceObjectArrays {
  /** Z position sign bytes */  zSign: Uint8Array;
  /** Z position high bytes */  zHi: Uint8Array;
  /** Z position low bytes */   zLo: Uint8Array;
  /** X position sign bytes */  xSign: Uint8Array;
  /** X position high bytes */  xHi: Uint8Array;
  /** X position low bytes */   xLo: Uint8Array;
  /** Y position sign bytes */  ySign: Uint8Array;
  /** Y position high bytes */  yHi: Uint8Array;
  /** Y position low bytes */   yLo: Uint8Array;
  /** Z velocity (sign-magnitude) */ zVel: Uint8Array;
  /** X velocity (sign-magnitude) */ xVel: Uint8Array;
  /** Y velocity (sign-magnitude) */ yVel: Uint8Array;
}

/** Zeroes, sign included, as in memory that the ROM has cleared */
const zero = (): Coordinate => ({ sign: 0, hi: 0, lo: 0 });

/** Reads -99 -99 -infinity until something is tracked, as in the ROM */
const noPosition = (): { x: Coordinate; y: Coordinate; z: Coordinate } => ({ x: zero(), y: zero(), z: zero() });

export class GameState {
  // === Mission / mode ===
  missionLevel: MissionLevel = MissionLevel.Novice;
  isDemoMode = false;
  /** Not in the ROM: the hidden god mode (GodMode.ts). reset() deliberately leaves it alone, so it lasts from mission to mission */
  godMode = false;
  isGameOver = false;
  isPaused = false;
  /** Outcome of the finished mission, null while playing. Set by endMission(). */
  missionResult: MissionResult | null = null;
  /** Frames the end screen has been shown, up to END_SCREEN_DELAY */
  endScreenFrames = 0;

  // === View ===
  viewMode: ViewMode = ViewMode.Front;
  /** 0 = Front view, 1 = Aft view (for projection shortcut) */
  shipView = 0;

  // === Counters ===
  count8 = 0;       // 0..7 wrap-around counter
  count256 = 0;     // 0..255 wrap-around counter
  /** Frames of 1/60 second. Unlike the counters above it goes on while paused, and never starts again */
  frame = 0;
  /** Work of the present game step in processor cycles, see Pace.ts */
  work = 0;
  clockTimer = 0; // Stardate clock countdown (40→0)
  idleCounterHi = 0;
  idleCounterLo = 0;

  // === Space objects ===
  obj: SpaceObjectArrays;
  /** Max space object index for current frame */
  maxSpaceObjIndex = NUMSPCOBJ_NORM - 1; // 16
  /** Max space object index from previous frame */
  oldMaxSpaceObjIndex = NUMSPCOBJ_NORM - 1;
  /** Computed pixel column for each object */
  pixelColumn: Int16Array = new Int16Array(MAX_SPACE_OBJECTS);
  /** Computed pixel row for each object */
  pixelRow: Int16Array = new Int16Array(MAX_SPACE_OBJECTS);
  /** Shape type for PLAYER objects 0..4 */
  shapeType: Uint8Array = new Uint8Array(5);
  /** Color register for PLAYER objects 0..4 */
  playerColor: Uint8Array = new Uint8Array(5);

  /** Where the empty target slots 0-2 have got to in z. In obj, z = 0 marks them as empty */
  emptyZ: Coordinate[] = [zero(), zero(), zero()];

  // === Velocity ===
  velocityLo = 0;  // Current velocity (low byte), $70
  velocityHi = 0;  // Current velocity (high byte), $C1
  newVelocity = 32; // Target velocity (set by speed keys)

  // === Combat ===
  /** Target (0-2) that the picture of our torpedo 0 and 1 touches after a game step, or -1 (PL3HIT, PL4HIT) */
  contact: [number, number] = [-1, -1];
  /** Pixels drawn in each line of a photon torpedo in the slots 2-4: random gaps, new in every step */
  torpedoGaps: Uint8Array = new Uint8Array(3 * TORPEDO_LINES).fill(0xFF);
  oldTrig0 = 1;    // Previous trigger state (1=not pressed, 0=pressed, SECOND_SHOT=a second torpedo is due)
  /** Joystick of this game step, -1 to 1 as in InputState. Zylon ships follow our turns ($C8, $C9) */
  joystickX = 0;
  joystickY = 0;

  // Zylon ships 0 and 1, see Maneuver.ts. Lists of 6 hold z0, z1, x0, x1, y0, y1
  controlledZylon = 0; // Ship that had the last turn ($A7)
  flightPattern: Uint8Array = new Uint8Array(2); // 0 = attack ($A8)
  milestoneTimer: Int8Array = new Int8Array(2); // Turns until new milestones ($AA)
  milestoneIndex: Uint8Array = new Uint8Array(6); // Velocity indices to head for ($AC)
  velocityIndex: Uint8Array = new Uint8Array(6); // Current velocity indices ($B2)
  isBackAttack: Uint8Array = new Uint8Array(2); // 1 = attacks from behind ($B8)
  followTimer: Int8Array = new Int8Array(4); // Game loops until x0, x1, y0, y1 follow our turn ($BA)
  torpedoDelay = 0; // Turns without a new Zylon torpedo ($BE)

  isTracking = 0;  // 1 = our torpedoes follow homingTarget ($86)
  homingTarget = 0; // PLAYER that was tracked when the trigger was last pressed ($89)
  /** Player/Missile pixels of the PLAYERs ($0C2A, $0BF9), by which torpedoes are steered */
  playerColumn: Uint8Array = new Uint8Array(5);
  playerRow: Uint8Array = new Uint8Array(5);
  barrelNr = 0;    // 0=left barrel, 1=right barrel
  lockOnLife = 0;  // Lock-on countdown

  // === Attack Computer ===
  /** Top left corner of its blip ($A0, $A1). The row moves down while the blip is drawn */
  blipColumn = 0;
  blipRow = 0;
  /** 0-4: draw the blip, 5-9: wait, 10: look at the target again ($A2) */
  blipCycle = 5;
  /** Rows of the blip that are drawn so far */
  blipRowsShown = 0;
  /** Bits of the x, y and z marker that are lit. All three are a full lock-on ($A3) */
  lockOnMarkers = 0;

  /** Index of the tracked PLAYER (TRACKDIGIT) */
  plTracked = 0;
  /** Zylon ship that has just fired and is not tracked yet, -1 = none (ZYLONATTACKER) */
  newAttacker = -1;
  /** Where the tracked object is, or was when the bearings last changed */
  trackedPosition = noPosition();
  hitBadness: HitBadness = HitBadness.NoHit;
  redAlertLife = 0;

  // === Torpedoes ===
  /** Lifetime of player torpedoes (index 0=PLAYER3, 1=PLAYER4), 0=inactive */
  torpedoLife: [number, number] = [0, 0];
  /** Lifetime of the Zylon torpedo (PLAYER2), 0=inactive ($EB) */
  zylonTorpedoLife = 0;
  /** Game loops the torpedo that last hit a target had been under way ($E2) */
  hitTorpedoAge = 0;

  // === Explosion ===
  explLife = 0;    // Explosion lifetime countdown

  // === Docking ===
  dockState: DockState = DockState.NotDocked;
  isStarbaseSector = false;

  // === Hyperwarp ===
  /** $C0: 0x00=off, 0x7F=engaged, 0xFF=hyperspace */
  warpState = 0;
  warpDepartureRow = 0x47;    // Center of chart ($8C)
  warpDepartureColumn = 0x43; // Center of chart ($8D)
  warpArrivalRow = 0x47;      // $8E
  warpArrivalColumn = 0x43;   // $8F
  /** Warp energy cost ÷10 ($91) */
  warpEnergy = 0;
  /** Computed arrival sector ($92) */
  arrivalSector = 0;
  /** Star trail creation delay counter ($C2) */
  trailDelay = 0;
  /** Star trail index pointer ($C3) */
  trailIndex = 48;
  /** Saved arrival column at engagement ($C4) */
  warpTempColumn = 0;
  /** Saved arrival row at engagement ($C5) */
  warpTempRow = 0;
  /** Veer-off velocity mask ($C6) */
  veerMask = 0;
  /** Arrival coordinate constraint mask ($C7) */
  vicinityMask = 0;

  // === Sector / navigation ===
  currentSector = 0x48;  // Starting sector (center of chart)
  /** 128-entry galactic chart (16 columns × 8 rows) */
  galaxyMap: Uint8Array = new Uint8Array(GC_SECTORS);

  // === Subsystems ===
  isTrackCompOn = false;
  drainShields = 0;  // 0=off, 8=on
  drainAttComp = 0;  // 0=off, 2=on
  drainEngines = 0;  // From DRAINRATETAB
  energyCount = 0;   // Fractional energy subunits
  shieldsColor = 0;  // 0=off, $A0=on

  // === Energy ===
  energyHi = 0x99;   // BCD high byte (99xx)
  energyLo = 0x99;   // BCD low byte (xx99) → 9999

  // === Scoring ===
  killCount = 0;
  score = 0;
  starbasesDestroyed = 0;

  // === Title / display ===
  newTitlePhrase = 0xFF; // $FF = hidden
  titlePhrase = 0xFF;
  titleLifetime = 0;
  /** Shown whenever nothing else is, until replaced; 0 = none (NEWTITLEPHR, $65) */
  queuedTitlePhrase = 0;

  // === Sound ===
  /** What happened since SoundEngine.update() last emptied this */
  soundQueue: SoundEvent[] = [];

  // === Galactic Chart ===
  /** What the chart shows. The sub-space radio copies galaxyMap to it, as long as it works */
  chartMap: Uint8Array = new Uint8Array(GC_SECTORS);
  /** Readouts below the chart: Zylon ships in the chosen sector, and energy to get there, ÷10 */
  chartTargets = 0;
  chartEnergy = 0;
  /** Star date in hundredths, 0..9999 ($09A3) */
  starDate = 0;

  // === Zylon movement ===
  zylonUnitTimer = ZYLON_TIMER_INIT;
  // Both start at 0, as cleared by the ROM (asm lines 2877-2890), so the first turn picks a starbase
  /** Starbase sector hunted by the Zylon units ($93). Picked again if there is no starbase in it */
  huntSector = 0;
  /** Zylon unit moves until a starbase is picked again ($9F) */
  huntTimer = 0;

  // === Damage state per subsystem (0=ok, 1=damaged, 2=destroyed) ===
  subsystemDamage: Uint8Array = new Uint8Array(6);

  // === VBI sync flag ===
  isVbiSync = false;

  constructor() {
    // Allocate space object arrays
    this.obj = {
      zSign: new Uint8Array(MAX_SPACE_OBJECTS),
      zHi:   new Uint8Array(MAX_SPACE_OBJECTS),
      zLo:   new Uint8Array(MAX_SPACE_OBJECTS),
      xSign: new Uint8Array(MAX_SPACE_OBJECTS),
      xHi:   new Uint8Array(MAX_SPACE_OBJECTS),
      xLo:   new Uint8Array(MAX_SPACE_OBJECTS),
      ySign: new Uint8Array(MAX_SPACE_OBJECTS),
      yHi:   new Uint8Array(MAX_SPACE_OBJECTS),
      yLo:   new Uint8Array(MAX_SPACE_OBJECTS),
      zVel:  new Uint8Array(MAX_SPACE_OBJECTS),
      xVel:  new Uint8Array(MAX_SPACE_OBJECTS),
      yVel:  new Uint8Array(MAX_SPACE_OBJECTS),
    };
  }

  /** Reset all state for a new game (mirrors INITCOLD + INITIALIZE) */
  reset(missionLevel = this.missionLevel): void {
    this.missionLevel = missionLevel;
    // Clear all space object arrays
    for (const arr of Object.values(this.obj)) {
      (arr as Uint8Array).fill(0);
    }

    this.emptyZ = [zero(), zero(), zero()];

    this.viewMode = ViewMode.Front;
    this.shipView = 0;
    this.count8 = 0;
    this.count256 = 0;
    this.work = 0;
    this.clockTimer = 0; // The first game loop is a clock tick (asm lines 2877-2890 and 8864)
    this.maxSpaceObjIndex = NUMSPCOBJ_NORM - 1;
    this.oldMaxSpaceObjIndex = NUMSPCOBJ_NORM - 1;
    this.velocityLo = 0;
    this.velocityHi = 0;
    this.newVelocity = 32; // Speed key '6'
    this.explLife = 0;
    this.dockState = DockState.NotDocked;
    this.isStarbaseSector = false;
    this.warpState = 0;
    this.warpDepartureRow = 0x47;
    this.warpDepartureColumn = 0x43;
    this.warpArrivalRow = 0x47;
    this.warpArrivalColumn = 0x43;
    this.warpEnergy = 0;
    this.arrivalSector = 0;
    this.trailDelay = 0;
    this.trailIndex = 48;
    this.warpTempColumn = 0;
    this.warpTempRow = 0;
    this.veerMask = 0;
    this.vicinityMask = 0; // Set by the first warp
    this.currentSector = 0x48;
    this.isTrackCompOn = false;
    this.drainShields = 0;
    this.drainAttComp = 0;
    // As in the ROM, engines use no energy until a speed key is pressed: it clears
    // this in asm lines 2877-2890 and then sets only the velocity (lines 2933-2934)
    this.drainEngines = 0;
    this.energyCount = 0;
    this.shieldsColor = 0;
    this.energyHi = 0x99;
    this.energyLo = 0x99;
    this.killCount = 0;
    this.score = 0;
    this.starbasesDestroyed = 0;
    this.isGameOver = false;
    this.isDemoMode = false;
    this.missionResult = null;
    this.endScreenFrames = 0;
    this.isVbiSync = false;
    this.isPaused = false;
    this.hitBadness = HitBadness.NoHit;
    this.redAlertLife = 0;
    this.subsystemDamage.fill(0);
    this.zylonUnitTimer = ZYLON_TIMER_INIT;
    this.huntSector = 0;
    this.huntTimer = 0;
    this.contact = [-1, -1];
    this.torpedoGaps.fill(0xFF);
    this.torpedoLife = [0, 0];
    this.zylonTorpedoLife = 0;
    this.hitTorpedoAge = 0;
    this.oldTrig0 = 1;
    this.joystickX = 0;
    this.joystickY = 0;
    this.controlledZylon = 0;
    this.flightPattern.fill(0);
    this.milestoneTimer.fill(0);
    this.milestoneIndex.fill(0);
    this.velocityIndex.fill(0);
    this.isBackAttack.fill(0);
    this.followTimer.fill(0);
    this.torpedoDelay = 0;
    this.isTracking = 0;
    this.homingTarget = 0;
    this.playerColumn.fill(0);
    this.playerRow.fill(0);
    this.barrelNr = 0;
    this.lockOnLife = 0;
    this.blipColumn = 0;
    this.blipRow = 0;
    this.blipCycle = 5;
    this.blipRowsShown = 0;
    this.lockOnMarkers = 0;
    this.plTracked = 0;
    this.newAttacker = -1;
    this.trackedPosition = noPosition();
    this.idleCounterHi = 0;
    this.idleCounterLo = 0;
    this.titlePhrase = 0xFF;
    this.newTitlePhrase = 0xFF;
    this.titleLifetime = 0;
    this.queuedTitlePhrase = 0;
    this.soundQueue = [];

    this.pixelColumn.fill(0);
    this.pixelRow.fill(0);
    this.shapeType.fill(0);
    this.playerColor.fill(0);

    // Initialize Galactic Chart with random Zylon/starbase distribution
    this.initGalaxyMap();

    // Initialize 12 stars with random positions
    this.chartMap.set(this.galaxyMap);
    this.chartTargets = 0;
    this.chartEnergy = 0;
    this.starDate = 0;
    this.initStars();
  }

  /**
   * Fill the Galactic Chart: mission level + 3 sectors each with 2, 3 and 4 Zylon ships,
   * and then as many with a starbase. Our ship's own sector starts empty.
   * Asm reference: lines 8515-8558 and 8576-8577.
   */
  private initGalaxyMap(): void {
    this.galaxyMap.fill(0);
    for (const type of [SectorType.Zylon2, SectorType.Zylon3, SectorType.Zylon4, SectorType.Starbase]) {
      // The ROM's comment says level + 2, but its loop (lines 8523-8556) runs once more
      for (let i = 0; i < this.missionLevel + 3; i++) {
        let sector: number;
        do {
          sector = randomByte() & 0x7F;
        } while (!this.canPlace(type, sector));
        this.galaxyMap[sector] = type;
      }
    }
  }

  /**
   * True if the setup may put this into a sector. Starbases need free sectors around them,
   * away from the edge of the chart, so none is surrounded from the start (asm lines 8537-8550).
   */
  private canPlace(type: SectorType, sector: number): boolean {
    const isFree = (i: number) => this.galaxyMap[i] === 0 && i !== this.currentSector;
    if (!isFree(sector)) return false;
    if (type !== SectorType.Starbase) return true;

    const column = sector % GC_COLUMNS;
    const isOnEdge = sector < GC_COLUMNS || sector >= GC_SECTORS - GC_COLUMNS
      || column === 0 || column === GC_COLUMNS - 1;
    return !isOnEdge && [-1, 1, -GC_COLUMNS, GC_COLUMNS].every(offset => isFree(sector + offset));
  }

  /**
   * Create a new star field of 12 stars (indices 5..16) for the current view.
   * Also called when the view changes. Asm: SETVIEW at lines 7227-7231.
   */
  initStars(): void {
    for (let i = 5; i <= 16; i++) this.initStar(i);
  }

  /** Place one star at a random position. Asm: INITPOSVEC/RNDINVXY at lines 9595-9682. */
  initStar(i: number): void {
    let x = ((randomByte() & 0x0F) << 8) | this.obj.xLo[i];
    let y = ((randomByte() & 0x0F) << 8) | this.obj.yLo[i];

    if (this.viewMode === ViewMode.Aft) {
      // Behind the ship, as far away as x or y, so that it starts near the screen edge
      const max = Math.max(x >> 8, y >> 8);
      x &= 0x0F00;
      y &= 0x0F00;
      this.setZ(i, { sign: 0, hi: 0xFF - max, lo: 0x80 });
    } else if (this.viewMode === ViewMode.LongRangeScan) {
      x = (randomByte() << 8) | this.obj.xLo[i];
      const zHi = randomByte();
      this.setZ(i, { sign: zHi & 1, hi: zHi, lo: this.obj.zLo[i] });
    } else {
      this.setZ(i, { sign: 1, hi: 0x0F, lo: this.obj.zLo[i] });
    }

    this.setX(i, coordFromSigned(randomByte() & 1 ? x : -x));
    this.setY(i, coordFromSigned(randomByte() & 1 ? y : -y));

    // Off-screen until the next projection
    this.pixelColumn[i] = -1;
    this.pixelRow[i] = -1;
  }

  /** Get z-position coordinate for a space object */
  getZ(index: number): Coordinate {
    return {
      sign: this.obj.zSign[index],
      hi: this.obj.zHi[index],
      lo: this.obj.zLo[index],
    };
  }

  /** Get x-position coordinate for a space object */
  getX(index: number): Coordinate {
    return {
      sign: this.obj.xSign[index],
      hi: this.obj.xHi[index],
      lo: this.obj.xLo[index],
    };
  }

  /** Get y-position coordinate for a space object */
  getY(index: number): Coordinate {
    return {
      sign: this.obj.ySign[index],
      hi: this.obj.yHi[index],
      lo: this.obj.yLo[index],
    };
  }

  /** Set z-position coordinate for a space object */
  setZ(index: number, c: Coordinate): void {
    this.obj.zSign[index] = c.sign;
    this.obj.zHi[index] = c.hi;
    this.obj.zLo[index] = c.lo;
  }

  /** Set x-position coordinate for a space object */
  setX(index: number, c: Coordinate): void {
    this.obj.xSign[index] = c.sign;
    this.obj.xHi[index] = c.hi;
    this.obj.xLo[index] = c.lo;
  }

  /** Set y-position coordinate for a space object */
  setY(index: number, c: Coordinate): void {
    this.obj.ySign[index] = c.sign;
    this.obj.yHi[index] = c.hi;
    this.obj.yLo[index] = c.lo;
  }
}
