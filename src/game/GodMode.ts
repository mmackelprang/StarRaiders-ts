/**
 * God mode — not in the ROM. A hidden mode for testing and for young players,
 * turned on and off by typing xxxxx, or on at startup with ?god in the address.
 */

import { GameState } from '../core/GameState';
import { Coordinate, coordToSigned } from '../math/PositionVector';
import { signedToVel, velToSigned } from '../math/FixedPoint';
import { BeepPattern, ViewMode } from '../types';
import { isComputerWorking, LOCK_ON } from './AttackComputer';
import { isTorpedoInFlight, viewRangeHi } from './Combat';
import { repairAllSubsystems } from './Damage';
import { drawnShape } from './DrawnShapes';
import { isTargetAlive } from './Tracking';

/** Fastest velocity a sign-magnitude byte holds, in KM per game step */
const MAX_VEL = 127;

/**
 * Turn god mode on or off. Turning it on repairs the ship; either way it beeps. Turning it off
 * puts out the lock-on, which may be god mode's own: the ROM's attack computer decides anew.
 */
export function toggleGod(state: GameState): void {
  state.godMode = !state.godMode;
  if (state.godMode) repairAllSubsystems(state);
  else state.lockOnMarkers = 0;
  state.soundQueue.push({ type: 'beep', pattern: BeepPattern.Acknowledge });
}

/**
 * A Zylon ship (PLAYER0/1) whose shape the front or aft view draws now, so a torpedo can hit it:
 * nearer than $2000 KM and on screen. The enemy arrows use this too
 */
export function isVisibleZylon(state: GameState, i: number): boolean {
  const isSpaceView = state.viewMode === ViewMode.Front || state.viewMode === ViewMode.Aft;
  return (i === 0 || i === 1) && isSpaceView && isTargetAlive(state, i) && drawnShape(state, i) !== null;
}

/**
 * After the tracking computer: full lock-on on a Zylon ship in view, the nearest one, with or
 * without the attack computer. A ship chosen with M stays chosen while it is in view.
 */
export function autoLockOn(state: GameState): void {
  if (!state.godMode || state.warpState !== 0 || state.isStarbaseSector) return;

  const visible = [0, 1].filter(i => isVisibleZylon(state, i));
  if (visible.length === 0) {
    // Where the ROM does not work the markers out, god mode's lock-on must not outlast its target
    if (state.viewMode !== ViewMode.Front || !isComputerWorking(state)) state.lockOnMarkers = 0;
    return;
  }
  if (!visible.includes(state.plTracked)) {
    state.plTracked = visible.reduce((a, b) => (viewRangeHi(state, b) < viewRangeHi(state, a) ? b : a));
  }
  state.lockOnMarkers = LOCK_ON.x | LOCK_ON.y | LOCK_ON.z;
  state.lockOnLife = 0;
}

/**
 * After the ROM's homing: each torpedo that follows a Zylon ship flies straight at the place the
 * ship will have after this step's motion, at up to 127 KM a step on the longest axis. Once
 * within reach it stays on the ship, and the usual collision check scores the hit.
 */
export function steerSureHits(state: GameState): void {
  if (!state.godMode || state.warpState !== 0 || state.isStarbaseSector || state.isTracking === 0) return;
  const target = state.homingTarget;
  if ((target !== 0 && target !== 1) || !isTargetAlive(state, target)) return;

  const { obj } = state;
  // Our torpedoes skip the forward motion (the bug at $A3C1), the target does not
  const shipVelocity = (state.velocityHi << 8) | state.velocityLo;
  const next = (coord: Coordinate, vel: number, extra = 0) => coordToSigned(coord) + velToSigned(vel) + extra;
  const goal = [
    next(state.getX(target), obj.xVel[target]),
    next(state.getY(target), obj.yVel[target]),
    next(state.getZ(target), obj.zVel[target], -shipVelocity),
  ];

  for (let t = 0; t < 2; t++) {
    if (!isTorpedoInFlight(state, t)) continue;
    const i = t + 3;
    const here = [state.getX(i), state.getY(i), state.getZ(i)].map(coordToSigned);
    const delta = goal.map((g, a) => g - here[a]);
    const longest = Math.max(...delta.map(Math.abs));
    // Scaled alike on all axes, so the torpedo flies a straight line. Integer division
    const vel = delta.map(d => (longest > MAX_VEL ? Math.trunc((d * MAX_VEL) / longest) : d));
    obj.xVel[i] = signedToVel(vel[0]);
    obj.yVel[i] = signedToVel(vel[1]);
    obj.zVel[i] = signedToVel(vel[2]);
  }
}
