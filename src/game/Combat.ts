/**
 * Combat system — torpedo firing, collision detection, hit processing.
 *
 * Asm reference: TRIGGER at lines 6438-6570, COLLISION at lines 6833-7001.
 *
 * Torpedoes are PLAYER objects 3 and 4 (indices 3 and 4).
 * They alternate between left and right barrels.
 * A hit needs contact of the drawn shapes and a matching z-range bucket.
 */

import { GameState } from '../core/GameState';
import { EXPLOSION_WORK } from '../core/Pace';
import { BARRELXTAB, HITMAXZTAB, HITMINZTAB } from '../data/CombatTables';
import {
  POS_SIGN_POS, POS_SIGN_NEG, TORPEDO_ENERGY_COST,
  NUMSPCOBJ_ALL, NUMSPCOBJ_NORM,
} from '../constants';
import { ShapeType, ViewMode, HitBadness, NoisePattern } from '../types';
import { Coordinate, coordToSigned } from '../math/PositionVector';
import { randomByte } from '../math/FixedPoint';
import { isLockedOn, noteShot } from './AttackComputer';
import { applyDamage } from './Damage';
import { subtractEnergy } from './Energy';
import { countZylons } from './GalaxyMap';
import { noteTarget } from './Homing';
import { endMission } from './Mission';

/** Torpedo z-velocity (positive = forward in Front view) */
const TORPEDO_Z_VEL = 102;
/** A barrel cannot relaunch while its torpedo's lifetime is >= this (asm line 6515) */
const TORPEDO_THROTTLE = 232;
/** Value of oldTrig0 after a shot at full lock-on: neither pressed nor released (asm lines 6522 and 6530) */
export const SECOND_SHOT = 0xA0;
/** Turns of the Zylon ships without a torpedo after a hit on our ship (asm lines 3962-3963) */
const TORPEDO_DELAY = 2;
/** Explosion fragments disappear one by one from this lifetime on (asm line 8858) */
const EXPLOSION_FADE = 24;
/** Torpedoes of this age or older cannot destroy a Zylon basestar (asm line 7009) */
const BASESTAR_TORPEDO_AGE = 15;

/**
 * Attempt to fire a torpedo.
 * Called when the trigger is pressed.
 *
 * @returns true if a torpedo was launched
 */
export function fireTorpedo(state: GameState): boolean {
  if (state.isGameOver || state.warpState !== 0) return false; // asm lines 6503-6504

  // The barrel number also selects the torpedo: PLAYER3 (left) or PLAYER4 (right)
  const barrel = state.barrelNr;

  // Throttle: this barrel's previous torpedo must be under way for > 23 game loops
  if (state.torpedoLife[barrel] >= TORPEDO_THROTTLE) return false;
  noteShot(state);
  noteTarget(state);
  if (isLockedOn(state)) state.oldTrig0 = SECOND_SHOT; // asm line 6530
  return launchTorpedo(state);
}

/**
 * Launch a second torpedo if the trigger is still pressed in the game loop after a shot at full
 * lock-on. It does not wait for its barrel to reload, and does not look for a target of its
 * own (asm lines 6508-6510).
 */
export function fireSecondTorpedo(state: GameState): boolean {
  return !state.isGameOver && state.warpState === 0 && launchTorpedo(state);
}

/** Asm reference: lines 6530-6568 */
function launchTorpedo(state: GameState): boolean {
  const barrel = state.barrelNr;
  const objIdx = barrel + 3;

  // Check if photon torpedoes subsystem is destroyed
  if (state.subsystemDamage[0] >= 2) return false; // SubSystem.Photons = 0

  // Next launch uses the other barrel (unless photons damaged at level 1)
  if (state.subsystemDamage[0] === 0) {
    state.barrelNr ^= 1;
  }

  // Initialize torpedo position: x = -256 (left) or +256 (right), y = -256, z = +1.
  // Negative coordinates are two's complement, so $FF00 with sign 0 is -256.
  state.obj.xSign[objIdx] = barrel === 1 ? POS_SIGN_POS : POS_SIGN_NEG;
  state.obj.xHi[objIdx] = BARRELXTAB[barrel];
  state.obj.xLo[objIdx] = 0x00;
  state.obj.ySign[objIdx] = POS_SIGN_NEG;
  state.obj.yHi[objIdx] = 0xFF;
  state.obj.yLo[objIdx] = 0x00;
  state.obj.zSign[objIdx] = POS_SIGN_POS;
  state.obj.zHi[objIdx] = 0x00;
  state.obj.zLo[objIdx] = 0x01;

  // Velocity: forward in z (direction depends on view)
  state.obj.xVel[objIdx] = 0;
  state.obj.yVel[objIdx] = 0;
  if (state.viewMode === ViewMode.Aft) {
    state.obj.zVel[objIdx] = 0x80 | TORPEDO_Z_VEL; // Negative z for aft
  } else {
    // Positive z for front. The ROM works it out from the view number (asm lines 6556-6560),
    // which makes torpedoes from the Long-Range Scan a little faster
    state.obj.zVel[objIdx] = TORPEDO_Z_VEL | (state.viewMode === ViewMode.LongRangeScan ? 0x10 : 0);
  }

  // Shape type
  state.shapeType[objIdx] = ShapeType.PhotonTorpedo;

  // Lifetime
  state.torpedoLife[barrel] = 255;

  // Energy cost
  subtractEnergy(state, TORPEDO_ENERGY_COST);
  state.soundQueue.push({ type: 'noise', pattern: NoisePattern.TorpedoLaunched });

  return true;
}

/** True if PLAYER3/4 (torpedo 0/1) currently is a photon torpedo in flight */
export function isTorpedoInFlight(state: GameState, t: number): boolean {
  return state.torpedoLife[t] > 0 && state.shapeType[t + 3] === ShapeType.PhotonTorpedo;
}

/**
 * True if a target slot (PLAYER0..2) is empty. Empty slots have z = 0.
 * Move them with moveSlotZ, or they drift into view as phantom targets.
 */
export function isEmptyTarget(state: GameState, i: number): boolean {
  return i < 3 && state.obj.zHi[i] === 0 && state.obj.zLo[i] === 0;
}

/**
 * Keep a target that lands exactly on z = 0, which marks an empty slot: Zylon ships fly through
 * there. A starbase has a guard of its own (updateDocking).
 */
export function keepTarget(state: GameState, i: number): void {
  if (!state.isStarbaseSector && isEmptyTarget(state, i)) state.obj.zLo[i] = 1;
}

/**
 * z of an object that may be an empty target slot. The ROM goes on moving and turning those. All
 * that is left of it is where the next object starts: it takes over the low bytes.
 */
export function slotZ(state: GameState, i: number): Coordinate {
  return isEmptyTarget(state, i) ? state.emptyZ[i] : state.getZ(i);
}

/** Move an object, or an empty target slot, which stays empty */
export function moveSlotZ(state: GameState, i: number, z: Coordinate): void {
  if (isEmptyTarget(state, i)) {
    state.emptyZ[i] = z;
    return;
  }
  state.setZ(i, z);
  keepTarget(state, i);
}

/** True if a PLAYER is there to be seen: spent torpedoes stay hidden until their slot is reused */
export function isPlayerPresent(state: GameState, i: number): boolean {
  if (i < 3) return !isEmptyTarget(state, i);
  return state.shapeType[i] !== ShapeType.PhotonTorpedo || isTorpedoInFlight(state, i - 3);
}

/** Distance along the line of sight, high byte: ABS(z) in the current view (asm line 6981) */
export function viewRangeHi(state: GameState, i: number): number {
  return state.viewMode === ViewMode.Aft ? state.obj.zHi[i] ^ 0xFF : state.obj.zHi[i];
}

/**
 * Update lifetimes of our torpedoes and the Zylon torpedo, and handle expiry.
 * Called each frame. Asm reference: lines 8829-8840.
 */
export function updateTorpedoes(state: GameState): void {
  for (let t = 0; t < 2; t++) {
    if (state.torpedoLife[t] > 0) {
      state.torpedoLife[t]--;
      if (state.torpedoLife[t] === 0) {
        // Torpedo expired — move off-screen
        const objIdx = t + 3;
        state.pixelColumn[objIdx] = -1;
        state.pixelRow[objIdx] = -1;
      }
    }
  }
  if (state.zylonTorpedoLife > 0 && state.shapeType[2] === ShapeType.PhotonTorpedo) {
    state.zylonTorpedoLife--;
    if (state.zylonTorpedoLife === 0) removeTarget(state, 2);
  }
}

/**
 * Check for torpedo-target collisions: the shapes touched in the picture that the last step left
 * (notePicture), and the torpedo now is at about the distance of the target. Asm reference:
 * lines 6954-7000. The ROM reads the hardware's collision registers.
 *
 * @returns the index of the hit target (0-2) or -1 if no hit
 */
export function checkCollisions(state: GameState): number {
  for (let t = 0; t < 2; t++) {
    if (!isTorpedoInFlight(state, t)) continue;
    const target = state.contact[t];
    if (target < 0 || isEmptyTarget(state, target)) continue;

    // Z-range check using bucket tables
    const rangeIdx = Math.min(hitRangeHi(state, target), 15) >> 1;
    const torpedoRange = hitRangeHi(state, t + 3);
    if (torpedoRange >= HITMINZTAB[rangeIdx] && torpedoRange < HITMAXZTAB[rangeIdx]) {
      state.hitTorpedoAge = 255 - state.torpedoLife[t];
      state.torpedoLife[t] = 0;
      state.lockOnLife = 0; // asm line 7016
      return target;
    }
  }
  return -1;
}

/** Distance for hits: the ROM takes every view but the front view for the aft view (asm lines 6981-6985) */
function hitRangeHi(state: GameState, i: number): number {
  return state.viewMode === ViewMode.Front ? state.obj.zHi[i] : state.obj.zHi[i] ^ 0xFF;
}

/**
 * Process a confirmed hit on a target. Asm reference: COLLISION at lines 7003-7080.
 */
export function processHit(state: GameState, targetIdx: number): void {
  const sector = state.currentSector;
  state.soundQueue.push({ type: 'targetHit', torpedoAge: state.hitTorpedoAge });

  if (state.isStarbaseSector) {
    state.isTracking = 0;
    if (state.godMode) return; // God mode: the starbase stays
    // Our own starbase: DOCKING removes it once it is off the chart (asm lines 7036-7045)
    state.galaxyMap[sector] = 0;
    state.score -= 3;
    return;
  }

  initExplosion(state, targetIdx);

  const shape = state.shapeType[targetIdx];
  // God mode: a torpedo of any age destroys a basestar
  if (shape === ShapeType.ZylonBasestar && state.hitTorpedoAge >= BASESTAR_TORPEDO_AGE && !state.godMode) return;

  removeTarget(state, targetIdx);
  if (shape === ShapeType.PhotonTorpedo || shape === ShapeType.Meteor) return;
  state.isTracking = 0; // asm line 7028

  // Zylon ship destroyed. A starbase is stored as 5, which is not a number of ships.
  const ships = state.galaxyMap[sector];
  if (ships >= 1 && ships <= 4) state.galaxyMap[sector] = ships - 1;
  state.score += 6;
  state.killCount++;
  if (countZylons(state) === 0) endMission(state, 'complete');
}

/** Empty a target slot: z = 0 marks it as such */
export function removeTarget(state: GameState, i: number): void {
  if (!isEmptyTarget(state, i)) state.emptyZ[i] = state.getZ(i);
  state.obj.zHi[i] = 0;
  state.obj.zLo[i] = 0;
  state.pixelColumn[i] = -1;
  state.pixelRow[i] = -1;
  if (i === 2) state.zylonTorpedoLife = 0;
}

/**
 * Initialize an explosion — create 32 fragments at indices 17-48.
 *
 * Asm reference: INITEXPL at lines 5853-5945.
 */
export function initExplosion(state: GameState, sourceIdx: number): void {
  state.work += EXPLOSION_WORK;
  state.explLife = 0x80; // 128 game loops
  state.maxSpaceObjIndex = NUMSPCOBJ_ALL - 1; // 48

  // Copy source position for fragments
  const srcZSign = state.obj.zSign[sourceIdx];
  const srcZHi = state.obj.zHi[sourceIdx];
  const srcZLo = state.obj.zLo[sourceIdx];
  const srcXSign = state.obj.xSign[sourceIdx];
  const srcXHi = state.obj.xHi[sourceIdx];
  const srcXLo = state.obj.xLo[sourceIdx];
  const srcYSign = state.obj.ySign[sourceIdx];
  const srcYHi = state.obj.yHi[sourceIdx];
  const srcYLo = state.obj.yLo[sourceIdx];

  const srcCol = state.pixelColumn[sourceIdx];
  const srcRow = state.pixelRow[sourceIdx];

  for (let i = 17; i <= 48; i++) {
    // Copy position from source
    state.obj.zSign[i] = srcZSign;
    state.obj.zHi[i] = srcZHi;
    state.obj.zLo[i] = srcZLo;
    state.obj.xSign[i] = srcXSign;
    state.obj.xHi[i] = srcXHi;
    state.obj.xLo[i] = srcXLo;
    state.obj.ySign[i] = srcYSign;
    state.obj.yHi[i] = srcYHi;
    state.obj.yLo[i] = srcYLo;

    // Scatter over a near ship's shape: 16 pixels wide, 16 lines = 8 rows tall (asm lines 5895-5897)
    state.pixelColumn[i] = srcCol - 8 + (randomByte() & 15);
    state.pixelRow[i] = srcRow - 4 + (randomByte() & 7);

    // Random velocities ±7
    state.obj.xVel[i] = randomByte() & 0x87; // Sign bit + 3 bits magnitude
    state.obj.yVel[i] = randomByte() & 0x87;
    state.obj.zVel[i] = randomByte() & 0x87;
  }
}

/**
 * Update explosion lifecycle each frame.
 */
export function updateExplosion(state: GameState): void {
  if (state.explLife === 0) return;

  // The flash of a hit ends early (asm lines 8852-8856)
  if (state.explLife < 112) state.hitBadness = HitBadness.NoHit;

  const isFading = state.explLife < EXPLOSION_FADE;
  state.explLife--;

  if (state.explLife === 0) {
    state.maxSpaceObjIndex = NUMSPCOBJ_NORM - 1;
  } else if (isFading && state.maxSpaceObjIndex >= NUMSPCOBJ_NORM) {
    // One fragment less in each loop (asm lines 8858-8861), but never a star
    state.maxSpaceObjIndex--;
  }
}

/**
 * Check if Zylon torpedo (PLAYER2, index 2) has hit the player.
 * The player is at the origin; a hit occurs when the torpedo's
 * z-coordinate is near 0 and x/y are within ±256 KM.
 */
export function checkZylonHit(state: GameState): boolean {
  // PLAYER2 is the Zylon torpedo, except in a starbase sector (asm line 3909)
  if (state.isStarbaseSector) return false;
  if (state.zylonTorpedoLife === 0) return false; // asm line 3912

  // The ROM tests only the high bytes for $FF or $00 (asm lines 3915-3928). Without the
  // sign, a torpedo at the negative edge of space, -65536..-65281 KM, would count as a hit.
  return [state.getX(2), state.getY(2), state.getZ(2)].every(coord => {
    const km = coordToSigned(coord);
    return km >= -256 && km < 256;
  });
}

/**
 * Process a Zylon torpedo hitting the player.
 * Shields up → flash + damage. Shields down → game over.
 * Asm reference: lines 3930-3966.
 */
export function processPlayerHit(state: GameState): void {
  if (state.isGameOver) return;

  const isAbsorbed = state.shieldsColor !== 0;
  if (isAbsorbed && !state.godMode) applyDamage(state); // Needs the torpedo's lifetime
  // Explosion at torpedo position
  initExplosion(state, 2);
  removeTarget(state, 2);
  state.torpedoDelay = TORPEDO_DELAY;

  if (isAbsorbed || state.godMode) { // God mode: the shields take every hit, at no cost
    state.hitBadness = HitBadness.ShieldsHit;
  } else {
    // No shields — destroyed
    state.hitBadness = HitBadness.Destroyed;
    endMission(state, 'destroyed');
    state.soundQueue.push({ type: 'shipDestroyed' });
  }

  if (!state.godMode) subtractEnergy(state, 100);
  state.soundQueue.push({ type: 'noise', pattern: NoisePattern.ShieldExplosion });
}
