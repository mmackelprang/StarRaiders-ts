/**
 * Hyperwarp system — marker selection, 4-phase warp, arrival.
 *
 * Asm reference: SELECTWARP at $B162, HYPERWARP at $A89B,
 * CALCWARP at $B1A7, ABORTWARP at $A901.
 *
 * WARPSTATE: $00=off, $7F=engaged, $FF=hyperspace.
 * When engaged, velocity drives the phase:
 *   0-127   = acceleration
 *   128-253 = star trail
 *   >=254   = triggers hyperspace transition
 */

import { GameState } from '../core/GameState';
import { WARPENERGYTAB } from '../data/VelocityTables';
import { VEERMASKTAB, VICINITYMASKTAB, WARPSTARXTAB, WARPSTARYTAB } from '../data/GalaxyTables';
import { NUMSPCOBJ_ALL, PF_CENTER_X, PF_CENTER_Y, POS_SIGN_POS } from '../constants';
import { randomByte } from '../math/FixedPoint';
import { coordFromSigned } from '../math/PositionVector';
import { BeepPattern, DockState, MissionLevel, SectorType, ShapeType, SubSystem, ViewMode } from '../types';
import { removeTarget } from './Combat';
import { spawnStarbase } from './Docking';
import { subtractEnergy } from './Energy';

/** Engage hyperwarp from Galactic Chart (keyboard 'H'). */
export function engageHyperwarp(state: GameState): void {
  if (state.warpState !== 0 || state.isGameOver) return; // Already engaged

  state.warpState = 0x7F;
  state.newVelocity = 255;
  state.drainEngines = 30; // Speed 7 drain

  // Initialize star trail tracking
  state.trailIndex = NUMSPCOBJ_ALL - 1; // 48
  state.trailDelay = 0;

  // Initialize Hyperwarp Target Marker (PLAYER3) at origin
  const pl = 3;
  state.obj.xHi[pl] = 0;
  state.obj.xLo[pl] = 0;
  state.obj.yLo[pl] = 0;
  state.obj.zVel[pl] = 0;
  // The slot can still have the velocity of a steered torpedo. The ROM clears it right away in
  // Novice missions. In others the marker keeps it until it first veers (asm lines 4776-4798)
  if (state.missionLevel === MissionLevel.Novice) state.obj.xVel[pl] = state.obj.yVel[pl] = 0;
  state.obj.zSign[pl] = POS_SIGN_POS;
  state.obj.xSign[pl] = POS_SIGN_POS;
  state.obj.ySign[pl] = POS_SIGN_POS;
  state.obj.yHi[pl] = 1;
  state.obj.zHi[pl] = 0x1F;
  state.obj.zLo[pl] = 0;
  state.shapeType[pl] = ShapeType.HyperwarpMarker;

  // Not drawn yet: an old torpedo position in this slot must not shift the arrival marker
  state.pixelColumn[pl] = -1;
  state.pixelRow[pl] = -1;

  // Save current arrival marker as temp for veer tracking
  state.warpTempColumn = state.warpArrivalColumn;
  state.warpTempRow = state.warpArrivalRow;

  // Bits 7..6 of the warp energy pick the veer strength (asm lines 7304-7315)
  state.veerMask = state.missionLevel === MissionLevel.Novice ? 0 : VEERMASKTAB[state.warpEnergy >> 6];
  if (state.godMode) state.veerMask = 0; // God mode: the marker does not veer

  state.newTitlePhrase = 0x11; // "HYPERWARP ENGAGED"
}

/** Abort hyperwarp (speed key during warp). Costs 100 energy. Asm reference: lines 4906-4909. */
export function abortHyperwarp(state: GameState): void {
  if (state.warpState === 0) return;
  endWarp(state);
  state.newTitlePhrase = 0x17; // "HYPERWARP ABORTED"
  // Penalty: 100 energy
  subtractEnergy(state, 100);
}

/**
 * Update hyperwarp each frame (Phase 19).
 * Velocity drives the 4-phase behavior.
 */
export function updateHyperwarp(state: GameState): void {
  if (state.warpState === 0) return;

  if (state.warpState === 0xFF) {
    // === HYPERSPACE PHASE: drain warp energy ===
    if (state.warpEnergy > 0) state.warpEnergy--;
    if (state.warpEnergy > 0) {
      subtractEnergy(state, 10);
    } else {
      // Warp complete — deceleration
      completeWarp(state);
    }
    return;
  }

  // === ENGAGED (warpState = 0x7F): velocity-driven phases ===
  const vel = state.velocityLo;

  if (vel >= 254) {
    // Transition to hyperspace
    state.warpState = 0xFF;
    state.velocityHi = 1;
    calcWarp(state);
    // Leave Zylon ships and their torpedo behind (asm lines 4969-4975). A starbase stays
    // until arrival, because DOCKING keeps it alive (asm lines 6179-6189).
    if (!state.isStarbaseSector) removeTargets(state);
    clearVessel(state);
    state.plTracked = 0; // asm line 4976
    state.newTitlePhrase = 0x1B; // "HYPERSPACE"
    state.soundQueue.push({ type: 'beep', pattern: BeepPattern.HyperwarpTransit });
    // Expand object count for trail objects
    state.maxSpaceObjIndex = NUMSPCOBJ_ALL - 1;
    return;
  }

  // The marker keeps its distance to our ship (asm lines 4757-4758)
  state.obj.zHi[3] = 0x1F;

  // Veer the Hyperwarp Target Marker (non-Novice) in 1 of 16 game loops. The ROM tests for a
  // random byte < 16, but after that the shift register of randomByte() gives no negative speeds.
  if (state.missionLevel > 0 && (randomByte() & 0x0F) === 0) {
    // Random veer velocity within mask
    state.obj.xVel[3] = (randomByte() | 0x10) & state.veerMask;
    state.obj.yVel[3] = (randomByte() | 0x10) & state.veerMask;
  }

  moveArrivalMarker(state);

  // Star trail creation (velocity 128-253)
  if (vel >= 128) {
    state.trailDelay--;
    if (state.trailDelay < 0) {
      state.trailDelay = 3;
      initTrail(state);
    }
  }
}

/**
 * Move the arrival marker by the offset of the Hyperwarp Target Marker (PLAYER3) from
 * its centered position. Asm reference: lines 4760-4784.
 */
function moveArrivalMarker(state: GameState): void {
  if (state.godMode) return; // God mode: the warp arrives where it was aimed
  const offset = state.viewMode === ViewMode.Front ? targetMarkerOffset(state) : blindOffset(state);
  if (!offset) return;
  state.warpArrivalColumn = (state.warpTempColumn + offset.columns) & 0x7F;
  state.warpArrivalRow = (state.warpTempRow + offset.rows) & 0x7F;
}

/**
 * The offset is in Player/Missile pixels, relative to column 125 and row 119. At n pixels
 * from the screen center the ROM puts a PLAYER at (asm lines 9408-9429 and 9480-9515)
 * - column 125 + n in the right half, 124 - n in the left half
 * - row 121 - 2 * n in the upper half, 122 + 2 * n in the lower half
 */
function targetMarkerOffset(state: GameState) {
  if (state.pixelColumn[3] < 0 || state.pixelRow[3] < 0) return null; // Not in view

  const columns = Math.abs(state.pixelColumn[3] - PF_CENTER_X);
  const rows = Math.abs(state.pixelRow[3] - PF_CENTER_Y);
  return {
    columns: state.obj.xSign[3] === POS_SIGN_POS ? columns : -1 - columns,
    rows: state.obj.ySign[3] === POS_SIGN_POS ? 2 - 2 * rows : 3 + 2 * rows,
  };
}

/**
 * Whoever does not steer by the marker, because another view is open, gets lost above Novice.
 * What the ROM's code does there (asm lines 4779-4784, checked by running it):
 * - Galactic Chart: a random column and row, which depend on each other.
 * - Aft view: the marker is behind us, in row 251. The column is random.
 * - Long-Range Scan: the marker's dot is 9 rows ahead of our ship, a full sector north.
 *
 * In Novice missions the ROM adds a fixed offset that depends on the view and on where the
 * warp starts, up to half the chart. That contradicts the marker that stays centered by itself
 * in these missions, so here they always arrive at the chosen position.
 */
function blindOffset(state: GameState) {
  if (state.missionLevel === MissionLevel.Novice) return null;
  switch (state.viewMode) {
    case ViewMode.LongRangeScan: {
      if (state.pixelColumn[3] < 0) return null;
      const columns = state.pixelColumn[3] - PF_CENTER_X;
      return { columns, rows: 2 * (state.pixelRow[3] - PF_CENTER_Y + 1) + 2 };
    }
    case ViewMode.Aft:
      return { columns: randomByte() - 125, rows: 251 - 119 };
    default: {
      const place = randomByte();
      return { columns: place - 125, rows: place - 119 };
    }
  }
}

/**
 * Keep the chart up to date while it is looked at. A damaged radio, and not only a destroyed
 * one, leaves it as it was. Asm reference: SELECTWARP at lines 7534-7544.
 */
export function updateChart(state: GameState): void {
  if (state.warpState !== 0 || state.viewMode !== ViewMode.GalacticChart) return;
  if (state.subsystemDamage[SubSystem.SubSpaceRadio] === 0) state.chartMap.set(state.galaxyMap);
  calcWarp(state);
}

/**
 * Move warp arrival marker on Galactic Chart.
 * Called every other game loop when in GC view.
 */
export function selectWarp(state: GameState, joystickX: number, joystickY: number): void {
  if (state.warpState !== 0) return;
  if (state.viewMode !== ViewMode.GalacticChart) return;
  if ((state.count8 & 1) !== 0) return; // Every other loop

  // Move arrival marker
  if (joystickX !== 0) {
    state.warpArrivalColumn = (state.warpArrivalColumn + joystickX) & 0x7F;
  }
  if (joystickY !== 0) {
    state.warpArrivalRow = (state.warpArrivalRow + joystickY) & 0x7F;
  }

  // Recalculate warp energy
  calcWarp(state);
}

/**
 * Calculate warp distance and energy cost.
 * Also computes arrival sector.
 * Asm: CALCWARP at $B1A7.
 */
function calcWarp(state: GameState): void {
  // Arrival sector from marker position
  const colSector = state.warpArrivalColumn >>> 3; // 0..15
  const rowBits = state.warpArrivalRow & 0x70;     // bits 6..4
  state.arrivalSector = rowBits | colSector;

  // Distance: Manhattan-like with height/2 (aspect ratio compensation)
  const deltaR = Math.abs(state.warpArrivalRow - state.warpDepartureRow);
  const deltaC = Math.abs(state.warpArrivalColumn - state.warpDepartureColumn);
  const distance = (deltaR >>> 1) + deltaC;

  // Energy from table
  const tableIdx = Math.min(distance >>> 3, 23);
  const remainder = distance & 0x03;
  state.warpEnergy = WARPENERGYTAB[tableIdx] + remainder;
  state.chartEnergy = state.warpEnergy;

  // Only a destroyed radio stops this count, a damaged one does not (asm lines 7637-7645)
  if (state.subsystemDamage[SubSystem.SubSpaceRadio] < 2) {
    const content = state.galaxyMap[state.arrivalSector];
    state.chartTargets = content === SectorType.Starbase ? 0 : content;
  }
}

/** Create a star trail burst (6 objects). Asm: INITTRAIL at $A9B4. */
function initTrail(state: GameState): void {
  // Turn on hyperwarp velocity and show the trail objects
  state.velocityHi = 1;
  state.maxSpaceObjIndex = NUMSPCOBJ_ALL - 1;

  // All 6 stars share one x and y coordinate, so that they form a line
  const pick = randomByte() & 3;
  const x = coordFromSigned((randomByte() & 1 ? 1 : -1) * (WARPSTARXTAB[pick] << 8));
  const y = coordFromSigned((randomByte() & 1 ? 1 : -1) * (WARPSTARYTAB[pick] << 8));

  for (let j = 0; j < 6; j++) {
    const idx = state.trailIndex;
    state.setX(idx, x);
    state.setY(idx, y);
    state.setZ(idx, coordFromSigned(0x1200 + 80 * (j + 1)));
    state.obj.xVel[idx] = 0;
    state.obj.yVel[idx] = 0;
    state.obj.zVel[idx] = 0;

    state.trailIndex--;
    if (state.trailIndex < 17) {
      state.trailIndex = NUMSPCOBJ_ALL - 1; // Wrap around
    }
  }
}

/** Complete warp — arrive at destination sector. */
function completeWarp(state: GameState): void {
  state.newTitlePhrase = 0x19; // "HYPERWARP COMPLETE"

  endWarp(state);
  removeTargets(state);
  state.isStarbaseSector = false; // asm line 4843

  // Update departure to arrival
  state.warpDepartureColumn = state.warpArrivalColumn;
  state.warpDepartureRow = state.warpArrivalRow;

  // Set vicinity mask based on arrival row
  const vicIdx = (state.warpArrivalRow >>> 1) & 0x07;
  state.vicinityMask = VICINITYMASKTAB[vicIdx];

  // Enter new sector
  state.currentSector = state.arrivalSector;

  // Check sector contents
  const sectorVal = state.galaxyMap[state.currentSector];
  if (sectorVal === 5) {
    spawnStarbase(state);
  } else if (sectorVal > 0 && sectorVal <= 4) {
    // Zylon sector. The ships come within a few game loops (Maneuver.ts)
    state.redAlertLife = 255;
    state.newTitlePhrase = 0x75; // "RED ALERT", instead of "HYPERWARP COMPLETE"
    state.soundQueue.push({ type: 'beep', pattern: BeepPattern.RedAlert });
  }
}

/** End hyperwarp — reset warp state and velocity. */
function endWarp(state: GameState): void {
  state.warpState = 0;
  state.velocityHi = 0;
  state.newVelocity = 0;
  state.drainEngines = 0;
  state.maxSpaceObjIndex = 16; // NUMSPCOBJ_NORM - 1

  // Remove the Hyperwarp Target Marker (asm lines 4964, 4973)
  state.shapeType[3] = ShapeType.PhotonTorpedo;
  state.torpedoLife[0] = 0;
  state.plTracked = 0; // asm line 4976
  clearVessel(state);
}

function removeTargets(state: GameState): void {
  for (let i = 0; i < 3; i++) removeTarget(state, i);
}

/** Remove the transfer vessel, or torpedo 1, and stop docking (asm lines 4974-4975) */
function clearVessel(state: GameState): void {
  state.shapeType[4] = ShapeType.PhotonTorpedo;
  state.torpedoLife[1] = 0;
  state.dockState = DockState.NotDocked;
}
