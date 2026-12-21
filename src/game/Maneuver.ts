/**
 * Enemy AI — Zylon ship spawning, maneuvering, and firing.
 *
 * Asm reference: MANEUVER at lines 5200-5900.
 *
 * Zylon ships are PLAYER objects 0 and 1.
 * On sector entry, they're spawned based on sector contents.
 * AI controls their flight patterns and torpedo firing.
 */

import { GameState } from '../core/GameState';
import { ZYLONSHAPTAB, ZYLONHOMVELTAB } from '../data/CombatTables';
import {
  POS_SIGN_POS, NEG,
} from '../constants';
import { randomByte } from '../math/FixedPoint';
import { coordFromSigned } from '../math/PositionVector';
import { MissionLevel, ShapeType, ViewMode } from '../types';
import { isEmptyTarget } from './Combat';

/**
 * Spawn Zylon ships in the current sector.
 * Called when entering a new sector.
 */
export function spawnZylons(state: GameState): void {
  const sectorVal = state.galaxyMap[state.currentSector];
  if (sectorVal === 0 || sectorVal === 5) return; // Empty or starbase

  const numZylons = Math.min(sectorVal, 2);
  for (let i = 0; i < numZylons; i++) spawnZylon(state, i);
}

/**
 * Place Zylon ship 0 or 1 at a random position ahead of our ship.
 * Asm: lines 5656-5682. Unlike there, ships do not start at >= $7100 KM,
 * because without attack flight patterns they would not come closer.
 */
function spawnZylon(state: GameState, i: number): void {
  state.obj.zSign[i] = POS_SIGN_POS;
  state.obj.zHi[i] = coastDistanceHi(state) + 0x18 + (randomByte() & 0x0F); // Range ~24-39
  state.obj.zLo[i] = randomByte();
  const xIsPos = randomByte() & 1;
  const x = ((0x08 + (randomByte() & 0x07)) << 8) | randomByte();
  state.setX(i, coordFromSigned(xIsPos ? x : -x));
  const yIsPos = randomByte() & 1;
  const y = ((0x04 + (randomByte() & 0x03)) << 8) | randomByte();
  state.setY(i, coordFromSigned(yIsPos ? y : -y));

  // Random initial velocity
  state.obj.xVel[i] = randomByte() & 0x83; // ±3
  state.obj.yVel[i] = randomByte() & 0x83;
  state.obj.zVel[i] = randomByte() & 0x83;

  state.shapeType[i] = ZYLONSHAPTAB[randomByte() & 7];
}

/** High byte of the distance our ship covers while it brakes: 1 KM/H per game loop */
function coastDistanceHi(state: GameState): number {
  const from = state.velocityLo;
  const to = state.newVelocity;
  return from <= to ? 0 : (from * (from + 1) - to * (to + 1)) >> 9;
}

/**
 * Refill an empty ship slot while the sector holds more Zylons than are alive.
 * Every 4th game loop checks the other slot. Asm reference: lines 5639-5658.
 */
function replaceZylon(state: GameState): void {
  if (state.isGameOver || (state.count256 & 3) !== 0) return;
  const i = (state.count256 >> 2) & 1;
  if (!isEmptyTarget(state, i)) return;
  const ships = state.galaxyMap[state.currentSector];
  const alive = isEmptyTarget(state, i ^ 1) ? 0 : 1;
  if (ships <= 4 && alive < ships) spawnZylon(state, i);
}

/**
 * Update Zylon ship AI each frame.
 * Simple flight pattern + occasional torpedo firing.
 */
export function maneuverZylons(state: GameState): void {
  // Not in a starbase sector or during hyperwarp (asm lines 5524-5526)
  if (state.warpState !== 0 || state.isStarbaseSector) return;

  replaceZylon(state);

  if (state.viewMode === ViewMode.GalacticChart) return;

  for (let i = 0; i < 2; i++) {
    // Skip inactive Zylons
    if (state.obj.zHi[i] === 0 && state.obj.zLo[i] === 0) continue;

    // Occasional velocity change (simple AI pattern)
    if ((state.count256 & 0x1F) === (i * 16)) {
      // Change direction randomly
      state.obj.xVel[i] = randomByte() & 0x87; // ±7
      state.obj.yVel[i] = randomByte() & 0x87;
    }
  }

  homeZylonTorpedo(state);

  // Zylon torpedo firing (PLAYER 2)
  if (state.count256 === 0 && !state.isGameOver) {
    fireZylonTorpedo(state);
  }
}

/**
 * Steer the Zylon torpedo toward our ship. Its x- and y-velocity depend on the
 * mission level. Asm reference: lines 5590-5607.
 */
function homeZylonTorpedo(state: GameState): void {
  if (state.shapeType[2] !== ShapeType.PhotonTorpedo) return;
  const towardNegative = ZYLONHOMVELTAB[state.missionLevel];
  const towardPositive = towardNegative & 0x7F;
  state.obj.xVel[2] = state.obj.xHi[2] & 0x80 ? towardPositive : towardNegative;
  state.obj.yVel[2] = state.obj.yHi[2] & 0x80 ? towardPositive : towardNegative;
}

/**
 * Fire a Zylon torpedo at the player.
 * The torpedo homes in based on mission level.
 */
function fireZylonTorpedo(state: GameState): void {
  const i = 2; // PLAYER2 = Zylon torpedo

  // Start from Zylon ship 0's position
  if (state.obj.zHi[0] === 0 && state.obj.zLo[0] === 0) return;

  // No torpedoes from behind in Novice missions (asm lines 5820-5828)
  const isBehind = state.obj.zSign[0] !== POS_SIGN_POS;
  if (isBehind && state.missionLevel === MissionLevel.Novice) return;

  state.obj.zSign[i] = state.obj.zSign[0];
  state.obj.zHi[i] = state.obj.zHi[0];
  state.obj.zLo[i] = state.obj.zLo[0];
  state.obj.xSign[i] = state.obj.xSign[0];
  state.obj.xHi[i] = state.obj.xHi[0];
  state.obj.xLo[i] = state.obj.xLo[0];
  state.obj.ySign[i] = state.obj.ySign[0];
  state.obj.yHi[i] = state.obj.yHi[0];
  state.obj.yLo[i] = state.obj.yLo[0];

  // 80 KM per game loop toward the player, who is at the origin
  state.obj.zVel[i] = isBehind ? 80 : NEG | 80;

  state.shapeType[i] = ShapeType.PhotonTorpedo;
  state.zylonTorpedoLife = 62; // Game loops (asm line 5843)
  homeZylonTorpedo(state);
}
