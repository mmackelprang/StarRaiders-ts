/** Situations and manoeuvres that several journeys need */

import { around, SPACE_VIEW } from '../driver.mjs';

/** At rest in a sector, right after a turn of a Zylon ship. They take turns every 4 frames */
const AT_REST = { newVelocity: 0, velocityLo: 0, velocityHi: 0, count256: 1 };

/** A spot on the path of the next torpedo. It leaves 256 KM to the side of and below the centre */
export const inSights = (state, z = 2048) => {
  return { x: state.nextBarrel === 'right' ? 256 : -256, y: -256, z };
};

const STILL = { vx: 0, vy: 0, vz: 0 };

/** Fields that make a Zylon ship stand still. In its next turns it slowly starts to move (asm 5767-5793) */
export const hover = slot => ({ flightPattern: { [slot]: 0 }, velocityIndex: { [slot]: 7, [slot + 2]: 7, [slot + 4]: 7 } });

/**
 * Something in the corner of the eye that takes up the only slot for meteors and Zylon torpedoes, for
 * as long as it can be seen. A meteor could enter a picture or destroy a ship that waits without
 * shields. With `kind: 'torpedo'` Zylon ships hold their fire too, and it stays ahead of a moving ship.
 * In the Long-Range Scan a greater distance keeps its flicker out of the middle.
 */
const decoy = ({ kind = 'meteor', z = 7900 } = {}) => ({
  zylonTorpedoLife: 100_000,
  objects: { 2: { kind, x: -15_000, y: 0, z, ...STILL } },
});
export const keepCalm = (game, options) => game.set(decoy(options));

/** Take the Zylon ships and their torpedo out of this sector, so that a journey can go on in peace */
export async function endFight(game) {
  const { sector } = await game.state();
  // Without a lifetime, or a torpedo right beside us would count as a hit at distance 0
  await game.set({ galaxyMap: { [sector]: 0 }, zylonTorpedoLife: 0, objects: { 0: { z: 0 }, 1: { z: 0 }, 2: { z: 0 } } });
}

/** Put one Zylon ship at a position, at rest for now and without a shot. The sector then holds `count` ships */
export async function placeZylon(game, position, { count = 1, slot = 0, kind = 'zylon fighter' } = {}) {
  const { sector } = await game.state();
  await game.set({
    ...AT_REST,
    ...hover(slot),
    ...decoy({ kind: 'torpedo' }),
    controlledZylon: slot,
    galaxyMap: { [sector]: count },
    objects: { ...decoy({ kind: 'torpedo' }).objects, [slot]: { kind, ...position, ...STILL } },
  });
}

/**
 * How many cells of the picture an object covers: compared with the same view after taking it away, since
 * stars nearby could pass for it. The ship must not move or turn. This uses up the object and one frame
 */
export async function cellsOf(game, index, size) {
  const object = (await game.state()).objects[index];
  if (object.column < 0) return 0;
  const seen = await game.picture();
  await game.set({ objects: { [index]: { z: 0 } } });
  await game.step(1);
  return (await game.picture()).changedCells(seen, around(object, size));
}

/** Arrange a Zylon whose torpedo hits our ship within a second or two */
export async function faceAttacker(game) {
  await placeZylon(game, { x: 0, y: 0, z: 3000 }); // Fires in its first turn
  await game.set({ torpedoDelay: 0, zylonTorpedoLife: 0, objects: { 2: { z: 0 } } });
}

/** Be hit several times. Stops early once `isEnough(state)` holds. Returns the hits taken and the state */
export async function takeHits(game, count, isEnough = () => false) {
  let hits = 0;
  let state = await game.state();
  while (hits < count && !isEnough(state)) {
    await game.until(s => !s.exploding, 200, 8);
    await faceAttacker(game);
    if (!await game.until(s => s.exploding, 600, 4)) break;
    hits++;
    await endFight(game); // The next shot would come soon
    state = await game.state();
  }
  return { hits, state };
}

/** Shoot at the ship in the sights. Returns the state right after the hit, or null */
export async function shootDown(game) {
  await game.press('Space');
  return game.until(s => s.exploding, 60);
}

export const sectorAt = (column, row) => row * 16 + column;
/** The region of the picture with a sector of the Galactic Chart */
export const cellOf = sector => ({ left: 16 + (sector & 15) * 8, top: 32 + (sector >> 4) * 16, width: 8, height: 16 });

/** The nearest sector, other than ours, whose contents satisfy the condition */
export function nearestSector(state, condition) {
  const distance = sector => Math.abs((sector & 15) - (state.sector & 15)) +
    Math.abs((sector >> 4) - (state.sector >> 4));
  return state.chart
    .map((contents, sector) => ({ contents, sector }))
    .filter(s => s.sector !== state.sector && condition(s.contents))
    .map(s => s.sector)
    .sort((a, b) => distance(a) - distance(b))[0];
}

/**
 * Move the warp marker on the Galactic Chart to the middle of a sector. Finds out
 * by trying which key moves it which way: the steering journey judges that.
 */
export async function selectSector(game, sector) {
  let { warpMarker, over } = await game.press('g');
  const target = { column: (sector & 15) * 8 + 3, row: (sector >> 4) * 16 + 7 };
  for (const [axis, keys] of [['column', ['ArrowRight', 'ArrowLeft']], ['row', ['ArrowDown', 'ArrowUp']]]) {
    const before = warpMarker[axis];
    ({ warpMarker } = await game.hold(keys[0], 4));
    if (((warpMarker[axis] - before) & 127) > 63) keys.reverse(); // The chart wraps around
    for (let tries = 0; tries < 200 && !over && warpMarker[axis] !== target[axis]; tries++) {
      const distance = target[axis] - warpMarker[axis];
      // The marker moves every other frame. The last frame decides, so rather stop short
      ({ warpMarker, over } = await game.hold(keys[distance > 0 ? 0 : 1], Math.max(1, 2 * Math.abs(distance) - 2)));
    }
    if (over) return game.state(); // Hit while looking at the chart
    if (warpMarker[axis] !== target[axis]) throw new Error(`The warp marker never reached ${axis} ${target[axis]}`);
  }
  return game.state();
}

/** Fly to a sector with the player's keys. Returns the state on arrival, or null */
export async function warpTo(game, sector) {
  await selectSector(game, sector);
  await game.press('f');
  await game.press('h');
  if (!await game.until(s => s.warp === 'hyperspace', 400, 4)) return null;
  return game.until(s => s.warp === 'off', 400);
}

/**
 * Check that the outcome of the mission is written across the space view. Call it once the mission
 * is over, with a picture from before. Text changes far more of the picture than debris and stars do
 */
export async function expectOutcomeShown(game, before) {
  await game.step(150); // The explosion is over, and Space works again
  await game.screenshot('end');
  const cells = (await game.picture()).changedCells(before, SPACE_VIEW);
  game.expect('the outcome is shown on the screen', cells >= 400, `${cells} cells`);
}

/** Losing a few units while waiting is normal: life support, engines, shields */
export const isAbout = (value, expected, tolerance = 2) => Math.abs(value - expected) <= tolerance;

/** Skip the waiting for the Zylons' next turn, but not the turn. A clock tick is 41 frames */
export async function nextTurn(game, message) {
  await game.set({ zylonUnitTimer: 0 });
  return game.until(s => s.message === message, 45);
}

/**
 * Leave one starbase, with Zylons on three sides and a unit about to take the fourth. Returns the
 * state when STARBASE SURROUNDED appears, or null. A unit rests in 1 of 256 turns (asm 11485), and the
 * others then break up the siege, so there is a second try.
 */
export async function besiege(game, starbase) {
  const { chart } = await game.state();
  const siege = { [starbase]: 5, [starbase - 1]: 2, [starbase + 1]: 2, [starbase + 16]: 2, [starbase - 32]: 1 };
  let surrounded = null;
  for (let i = 0; i < 2 && !surrounded; i++) {
    await game.set({ huntTimer: 0, galaxyMap: Object.fromEntries(chart.map((_, sector) => [sector, siege[sector] ?? 0])) });
    surrounded = await nextTurn(game, 'STARBASE SURROUNDED');
  }
  return surrounded;
}
