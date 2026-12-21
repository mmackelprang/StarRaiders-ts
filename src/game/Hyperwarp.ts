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
import { NUMSPCOBJ_ALL, POS_SIGN_POS } from '../constants';
import { randomByte } from '../math/FixedPoint';
import { coordFromSigned } from '../math/PositionVector';
import { DockState, ViewMode, ShapeType } from '../types';
import { removeTarget } from './Combat';
import { spawnStarbase } from './Docking';
import { spawnZylons } from './Maneuver';

/** Engage hyperwarp from Galactic Chart (keyboard 'H'). */
export function engageHyperwarp(state: GameState): void {
  if (state.warpState !== 0) return; // Already engaged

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
  state.obj.zSign[pl] = POS_SIGN_POS;
  state.obj.xSign[pl] = POS_SIGN_POS;
  state.obj.ySign[pl] = POS_SIGN_POS;
  state.obj.yHi[pl] = 1;
  state.obj.zHi[pl] = 0x1F;
  state.obj.zLo[pl] = 0;
  state.shapeType[pl] = ShapeType.HyperwarpMarker;

  // Save current arrival marker as temp for veer tracking
  state.warpTempColumn = state.warpArrivalColumn;
  state.warpTempRow = state.warpArrivalRow;

  // Set veer mask based on warp energy / mission level
  const veerIdx = (state.warpEnergy >>> 3) & 0x03;
  state.veerMask = VEERMASKTAB[veerIdx];

  state.newTitlePhrase = 0x11; // "HYPERWARP ENGAGED"
}

/** Abort hyperwarp (trigger during warp). Costs 100 energy. */
export function abortHyperwarp(state: GameState): void {
  if (state.warpState === 0) return;
  endWarp(state);
  state.newTitlePhrase = 0x17; // "HYPERWARP ABORTED"
  // Penalty: 100 energy
  subtractBcdEnergy(state, 100);
}

/**
 * Update hyperwarp each frame (Phase 19).
 * Velocity drives the 4-phase behavior.
 */
export function updateHyperwarp(state: GameState): void {
  if (state.warpState === 0) return;

  if (state.warpState === 0xFF) {
    // === HYPERSPACE PHASE: drain warp energy ===
    if (state.warpEnergy > 0) {
      state.warpEnergy--;
      subtractBcdEnergy(state, 10);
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
    // Leave the old sector's Zylon ships, torpedo or starbase behind (asm lines 4969-4975)
    for (let i = 0; i < 3; i++) removeTarget(state, i);
    state.isStarbaseSector = false;
    clearVessel(state);
    state.newTitlePhrase = 0x13; // "HYPERSPACE"
    // Expand object count for trail objects
    state.maxSpaceObjIndex = NUMSPCOBJ_ALL - 1;
    return;
  }

  // The marker keeps its distance to our ship (asm lines 4757-4758)
  state.obj.zHi[3] = 0x1F;

  // Veer the Hyperwarp Target Marker (non-Novice)
  if (state.missionLevel > 0 && (randomByte() & 0x0F) === 0) {
    // Random veer velocity within mask
    const veer = randomByte() & state.veerMask;
    state.obj.xVel[3] = veer;
    state.obj.yVel[3] = (randomByte() & state.veerMask) ^ 0x80;
  }

  // Update arrival marker position from PLAYER3's drift
  // (offset from center position: column 125, row 119 in PM coords)
  const pl3Col = state.pixelColumn[3];
  const pl3Row = state.pixelRow[3];
  if (pl3Col >= 0 && pl3Row >= 0) {
    state.warpArrivalColumn = (state.warpTempColumn + (pl3Col - 80)) & 0x7F;
    state.warpArrivalRow = (state.warpTempRow + (pl3Row - 48)) & 0x7F;
  }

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
  state.newTitlePhrase = 0x15; // "HYPERWARP COMPLETE"

  endWarp(state);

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
    // Zylon sector — spawn enemies and red alert
    spawnZylons(state);
    state.redAlertLife = 255;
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
  clearVessel(state);
}

/** Remove the transfer vessel, or torpedo 1, and stop docking (asm lines 4974-4975) */
function clearVessel(state: GameState): void {
  state.shapeType[4] = ShapeType.PhotonTorpedo;
  state.torpedoLife[1] = 0;
  state.dockState = DockState.NotDocked;
}

/** Subtract BCD energy (decimal amount). */
function subtractBcdEnergy(state: GameState, amount: number): void {
  let total = (state.energyHi >> 4) * 1000 + (state.energyHi & 0xF) * 100 +
              (state.energyLo >> 4) * 10 + (state.energyLo & 0xF);
  total -= amount;
  if (total <= 0) {
    state.energyHi = 0;
    state.energyLo = 0;
    state.isGameOver = true;
    return;
  }
  state.energyHi = (Math.floor(total / 1000) << 4) | (Math.floor(total / 100) % 10);
  state.energyLo = (Math.floor(total / 10) % 10 << 4) | (total % 10);
}
