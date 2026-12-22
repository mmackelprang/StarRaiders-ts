/** Flies like a player: only keys, chosen by looking at the state. Never uses set() */

import { selectSector } from './play.mjs';

const RADIANS_PER_FRAME = 1 / 64; // Turning speed while an arrow key is held (ROTATE)
const SPEED_OF_KEY = { 0: 0, 3: 4, 4: 8, 6: 32, 7: 64, 8: 96 };
const SHIELDS = 2;
const COMPUTER = 3;
const STARBASE = 2;
/** Ships are drawn from 8192 KM on */
const isSeen = ship => ship.z > 0 && ship.z < 8000;
const CLOSE = 2000;

const canFly = state => state.screen === 'playing' && !state.over;

/**
 * Hold the arrow that brings an object closer to a direction, given as x and y per KM ahead.
 * Returns the state afterwards, or null without touching a key when it is there already.
 */
async function steer(game, object, { x = 0, y = 0, tolerance = 0.05 }) {
  if (object.z <= 0) {
    return game.hold(object.x >= 0 ? 'ArrowRight' : 'ArrowLeft', 16);
  }
  const right = object.x / object.z - x;
  const up = object.y / object.z - y;
  const isSideways = Math.abs(right) >= Math.abs(up);
  const error = isSideways ? right : up;
  if (Math.abs(error) <= tolerance) return null;
  const key = isSideways ? (error > 0 ? 'ArrowRight' : 'ArrowLeft') : (error > 0 ? 'ArrowDown' : 'ArrowUp');
  return game.hold(key, Math.min(16, Math.ceil(Math.atan(Math.abs(error)) / RADIANS_PER_FRAME)));
}

/** Press a speed key, unless the ship already is set to that speed */
async function setSpeed(game, state, key) {
  if (state.targetSpeed !== SPEED_OF_KEY[key]) await game.press(String(key));
}

/**
 * Warp to a sector, keeping the target marker in the middle. `fidget` runs all the time on the way.
 * The marker can only be steered in the front view, so after a change of view the ship may end up elsewhere.
 * Returns the state on arrival, or null if the warp did not take the ship there.
 */
export async function warp(game, sector, { maxFrames, fidget = async () => {} }) {
  await selectSector(game, sector);
  await game.press('f');
  let state = await game.press('h');
  const giveUp = game.frames + maxFrames;
  while (canFly(state) && state.warp !== 'off' && game.frames < giveUp) {
    state = await fidget() ?? state;
    const marker = state.objects[3];
    if (state.warp !== 'engaged' || state.view !== 'front' || marker.column < 0) state = await game.step(8);
    else if (marker.column > 82) state = await game.hold('ArrowRight', 1);
    else if (marker.column < 78) state = await game.hold('ArrowLeft', 1);
    else if (marker.row > 49) state = await game.hold('ArrowUp', 1);
    else if (marker.row < 45) state = await game.hold('ArrowDown', 1);
    else state = await game.step(8);
  }
  return canFly(state) && state.warp === 'off' && state.sector === sector ? state : null;
}

/** Fight the Zylons in this sector until they or we are gone, or time is up */
export async function fight(game, maxFrames) {
  const giveUp = game.frames + maxFrames;
  let state = await game.press('f');
  while (game.frames < giveUp && canFly(state)) {
    const ships = state.objects.slice(0, 2).filter(o => o.active && o.kind.startsWith('zylon'));
    if (ships.length === 0 && !(state.chart[state.sector] >= 1 && state.chart[state.sector] <= 4)) return;
    if (!state.shieldsOn && state.damage[SHIELDS] < 2) await game.press('s');

    const effort = o => (o.z > 0 ? o.z : 1e6);
    const [target] = ships.sort((a, b) => effort(a) - effort(b));
    if (!target) {
      state = await game.step(8);
      continue;
    }
    if (!state.computerOn && state.damage[COMPUTER] < 2) state = await game.press('c');
    await setSpeed(game, state, isSeen(target) ? 0 : 8);
    // Torpedoes must touch the ship, and it moves on while they fly. So keep it in the middle, where the
    // attack computer locks on, and shoot from close up. A torpedo without lock-on flies 256 KM below our course
    const steered = await steer(game, target, { y: isSeen(target) ? 0 : -256 / target.z, tolerance: 0.03 });
    if (steered) state = steered;
    else if (target.z < CLOSE) {
      await game.hold('Space', 2); // Long enough for both barrels
      state = await game.step(4);
    } else state = await game.step(4);
  }
}

/** One small correction towards the docking window: starbase just above the middle (asm 6209-6219) */
export async function centreStarbase(game, base) {
  if (base.column > 84) return game.hold('ArrowRight', 1);
  if (base.column < 76) return game.hold('ArrowLeft', 1);
  if (base.row > 44) return game.hold('ArrowUp', 1);
  if (base.row < 41) return game.hold('ArrowDown', 1);
  return game.step(1);
}

/** Slow down in time: the ship loses 1 KM a frame each frame */
const approachKey = z => (z > 10000 ? 8 : z > 3000 ? 7 : z > 1200 ? 6 : z > 600 ? 4 : z > 450 ? 3 : 0);

/** Fly to the starbase in this sector and dock. Returns whether the transfer completed */
export async function dock(game, maxFrames) {
  const giveUp = game.frames + maxFrames;
  let state = await game.press('f');
  while (game.frames < giveUp && canFly(state) && state.inStarbaseSector) {
    if (state.docking === 1) return true;
    const base = state.objects[STARBASE];
    if (state.docking !== 0) state = await game.step(8);
    else if (base.z > 0 && base.z < 500 && base.column >= 0 && state.targetSpeed === 0) state = await centreStarbase(game, base);
    else {
      await setSpeed(game, state, base.z > 0 ? approachKey(base.z) : 0);
      state = await steer(game, base, { y: 0.1 }) ?? await game.step(base.z > 3000 ? 16 : 2);
    }
  }
  return state.docking === 1;
}
