/**
 * What the Zylons do: new ships, their flight patterns and their torpedoes. Also meteors,
 * which share PLAYER2 with the Zylon torpedo.
 *
 * Asm reference: MANEUVER at lines 5524-5849 and INITPOSVEC at lines 9595-9682. The steering of our own
 * torpedoes at its beginning is in Homing.ts.
 *
 * A ship does not get a velocity but an index into ZYLONVELTAB for each axis: 0 is +62 KM/H,
 * 15 is -62 KM/H. In each of its turns the index moves by 1 toward a milestone. In the attack
 * pattern the milestones pull the ship back and forth across our line of sight.
 */

import { ZYLONFLPATTAB, ZYLONHOMVELTAB, ZYLONSHAPTAB, ZYLONVELTAB } from '../data/CombatTables';
import { NEG, POS_SIGN_NEG, POS_SIGN_POS } from '../constants';
import { GameState } from '../core/GameState';
import { randomByte } from '../math/FixedPoint';
import { coordFromSigned } from '../math/PositionVector';
import { MissionLevel, ShapeType, ViewMode } from '../types';
import { isEmptyTarget, keepTarget, slotZ } from './Combat';
import { SCAN_DOT, shapeOffset } from './DrawnShapes';

/** PLAYER2: the Zylon torpedo or a meteor */
const TORPEDO = 2;
const TORPEDO_LIFE = 62;
const TORPEDO_SPEED = 80;
const METEOR_LIFE = 60;
const METEOR_SPEED = 8;
const ATTACK = 0;
const LAST_INDEX = 15;
/** Turns until a ship chooses new directions, minus 1 */
const MILESTONE_TURNS = 120;
/** A ship farther ahead or behind neither attacks nor shoots (high byte) */
const ATTACK_RANGE = 0x20;

/** Phase 25: called in every game loop */
export function maneuverZylons(state: GameState): void {
  // Not in a starbase sector or during hyperwarp (asm lines 5524-5526)
  if (state.warpState !== 0 || state.isStarbaseSector) return;

  followRotation(state);
  steerZylonTorpedo(state);

  if ((state.count256 & 3) === 0) maneuverNextShip(state);
  else tryMeteor(state);
}

/**
 * Turning away does not shake them off: ships change their sideways and upward velocity with
 * our joystick, the faster ones more often (asm lines 5555-5588).
 */
function followRotation(state: GameState): void {
  const { velocityIndex, followTimer } = state;
  const direction = state.viewMode === ViewMode.Front ? 1 : -1;

  for (let n = 0; n < followTimer.length; n++) {
    if (--followTimer[n] >= 0) continue;
    const joystick = n < 2 ? state.joystickX : state.joystickY;
    // The z-indices of both ships come first
    const index = Math.max(0, Math.min(LAST_INDEX, velocityIndex[n + 2] + joystick * direction));
    velocityIndex[n + 2] = index;
    followTimer[n] = 2 * Math.min(index, LAST_INDEX - index);
  }
}

/** Guide the Zylon torpedo toward our ship, by mission level (asm lines 5590-5607) */
function steerZylonTorpedo(state: GameState): void {
  if (state.shapeType[TORPEDO] !== ShapeType.PhotonTorpedo) return;
  const towardNegative = ZYLONHOMVELTAB[state.missionLevel];
  const towardPositive = towardNegative & 0x7F;
  state.obj.xVel[TORPEDO] = state.obj.xHi[TORPEDO] & 0x80 ? towardPositive : towardNegative;
  state.obj.yVel[TORPEDO] = state.obj.yHi[TORPEDO] & 0x80 ? towardPositive : towardNegative;
}

/**
 * A meteor appears now and then if PLAYER2 is free or cannot be seen now. The latter takes away
 * a torpedo that flies behind our back (asm lines 5614-5637).
 */
function tryMeteor(state: GameState): void {
  if (state.isGameOver) return;
  if (shapeOffset(state, TORPEDO) !== 0 && state.zylonTorpedoLife > 0) return;
  if (randomByte() >= 4) return;

  state.shapeType[TORPEDO] = ShapeType.Meteor;
  placeMeteor(state);
  state.zylonTorpedoLife = METEOR_LIFE; // Does not run out (asm lines 8831-8832)
  state.obj.xVel[TORPEDO] = 0;
  state.obj.yVel[TORPEDO] = 0;
  state.obj.zVel[TORPEDO] = NEG | METEOR_SPEED;
  hideUntilProjected(state, TORPEDO);
}

/** INITPOSVEC for a PLAYER: like a new star, but the low bytes stay (asm lines 9595-9641) */
function placeMeteor(state: GameState): void {
  const { obj } = state;
  const i = TORPEDO;
  const y = randomByte() & 0x0F;
  let x = randomByte() & 0x0F;
  let z = 0x0F;
  let zSign = POS_SIGN_POS;

  if (state.viewMode === ViewMode.Aft) {
    zSign = POS_SIGN_NEG;
    z = 0xFF & -Math.max(x, y);
    obj.xLo[i] = 0;
    obj.yLo[i] = 0;
    obj.zLo[i] = 0x80;
  } else if (state.viewMode === ViewMode.LongRangeScan) {
    x = randomByte();
    z = randomByte();
    zSign = z & 1;
  }

  state.setZ(i, { sign: zSign, hi: z, lo: slotZ(state, i).lo });
  placeSideways(state, i, x, y);
  keepTarget(state, i);
}

/** Set the high bytes of x and y, then change their signs at random (RNDINVXY, asm lines 9660-9682) */
function placeSideways(state: GameState, i: number, xHi: number, yHi: number): void {
  const y = yHi << 8 | state.obj.yLo[i];
  const x = xHi << 8 | state.obj.xLo[i];
  state.setY(i, coordFromSigned(randomByte() & 1 ? y : -y));
  state.setX(i, coordFromSigned(randomByte() & 1 ? x : -x));
}

/** Every 4th game loop one ship has its turn (asm lines 5640-5849) */
function maneuverNextShip(state: GameState): void {
  state.controlledZylon ^= 1;
  const ship = state.controlledZylon;

  if (isEmptyTarget(state, ship)) {
    const alive = isEmptyTarget(state, ship ^ 1) ? 0 : 1;
    if (state.isGameOver || alive >= state.galaxyMap[state.currentSector]) {
      tryMeteor(state);
      return;
    }
    addShip(state, ship);
  }

  updateFlightPattern(state, ship);
  updateMilestones(state, ship);
  accelerate(state, ship);
  tryToFire(state, ship);
}

/** A new ship, far ahead of us. It keeps the velocity of the last one (asm lines 5656-5682) */
function addShip(state: GameState, ship: number): void {
  const type = randomByte() & 7;
  state.shapeType[ship] = ZYLONSHAPTAB[type];
  state.flightPattern[ship] = state.missionLevel === MissionLevel.Novice ? ATTACK : ZYLONFLPATTAB[type];
  state.milestoneTimer[ship] = 1;

  const y = randomByte() & state.vicinityMask;
  const x = (y + 19) & 0xFF;
  state.setZ(ship, { sign: POS_SIGN_POS, hi: x | 0x71, lo: slotZ(state, ship).lo });
  placeSideways(state, ship, x, y);
  hideUntilProjected(state, ship);
}

/** A ship attacks once it is near and either behind us or in view, not as a dot (asm lines 5685-5699) */
function updateFlightPattern(state: GameState, ship: number): void {
  if (state.obj.zHi[ship] >= ATTACK_RANGE) return;
  const offset = shapeOffset(state, ship);
  if (state.obj.zSign[ship] !== POS_SIGN_POS || (offset !== 0 && offset !== SCAN_DOT)) state.flightPattern[ship] = ATTACK;
}

/** Choose the velocities a ship heads for (asm lines 5702-5764) */
function updateMilestones(state: GameState, ship: number): void {
  const { milestoneIndex, obj } = state;

  if (--state.milestoneTimer[ship] < 0) {
    state.milestoneTimer[ship] = MILESTONE_TURNS;
    // The mission level, halved once or twice
    state.isBackAttack[ship] = state.missionLevel >> (randomByte() < 48 ? 1 : 2);
    const index = state.flightPattern[ship];
    let next = index;
    for (let n = ship; n < 6; n += 2) {
      if (randomByte() & 0x80) next = next ^ LAST_INDEX;
      milestoneIndex[n] = next;
    }
  }

  if (state.flightPattern[ship] !== ATTACK) return;
  milestoneIndex[ship] = attackDistance(state, ship);
  milestoneIndex[ship + 2] = obj.xSign[ship] === POS_SIGN_POS ? LAST_INDEX : 0;
  milestoneIndex[ship + 4] = obj.ySign[ship] === POS_SIGN_POS ? LAST_INDEX : 0;
}

/** From the front, a ship turns around at 2560 KM; from behind, at 2816 KM behind us (asm lines 5739-5753) */
function attackDistance(state: GameState, ship: number): number {
  const z = state.obj.zHi[ship];
  if (state.isBackAttack[ship] & 1) {
    if (z >= 0xF5) return LAST_INDEX;
  } else if (z < 0x0A) return 0;
  return state.obj.zSign[ship] === POS_SIGN_POS ? LAST_INDEX : 0;
}

/**
 * One step toward the chosen velocities (asm lines 5767-5793). The ship still flies with the index
 * from before the step: the ROM changes it in memory only, after loading it (asm lines 5769-5783).
 */
function accelerate(state: GameState, ship: number): void {
  const { obj, velocityIndex, milestoneIndex } = state;
  [obj.zVel, obj.xVel, obj.yVel].forEach((velocity, axis) => {
    const n = ship + 2 * axis;
    velocity[ship] = ZYLONVELTAB[velocityIndex[n]];
    velocityIndex[n] += Math.sign(milestoneIndex[n] - velocityIndex[n]);
  });
}

/** Shoot at our ship, as soon as the last torpedo is gone (asm lines 5798-5849) */
function tryToFire(state: GameState, ship: number): void {
  if (state.isGameOver) return;
  if (state.shapeType[TORPEDO] === ShapeType.PhotonTorpedo) {
    if (state.zylonTorpedoLife > 0) return;
    if (state.torpedoDelay > 0) {
      state.torpedoDelay--;
      return;
    }
  }

  // Between -512 and +767 KM. The ROM's comment says -768, its code does not
  const { obj } = state;
  if (((obj.yHi[ship] + 2) & 0xFF) >= 5) return;

  // No torpedoes from behind in Novice missions
  const isAhead = obj.zSign[ship] === POS_SIGN_POS;
  if (!isAhead && state.missionLevel === MissionLevel.Novice) return;
  if ((isAhead ? obj.zHi[ship] : obj.zHi[ship] ^ 0xFF) >= ATTACK_RANGE) return;

  obj.zVel[TORPEDO] = isAhead ? NEG | TORPEDO_SPEED : TORPEDO_SPEED;
  state.shapeType[TORPEDO] = ShapeType.PhotonTorpedo;
  state.zylonTorpedoLife = TORPEDO_LIFE;
  state.newAttacker = ship;
  state.setZ(TORPEDO, state.getZ(ship));
  state.setX(TORPEDO, state.getX(ship));
  state.setY(TORPEDO, state.getY(ship));
  hideUntilProjected(state, TORPEDO);
}

/** The slot can still have the pixel of its last object */
function hideUntilProjected(state: GameState, i: number): void {
  state.pixelColumn[i] = -1;
  state.pixelRow[i] = -1;
}
