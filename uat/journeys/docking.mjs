import { around } from '../driver.mjs';
import { isAbout, nearestSector, warpTo } from '../lib/play.mjs';

export const name = 'docking';
export const stage = 1;

const THERE = 'a starbase is waiting in its sector';
const REST = [
  'the starbase can be seen', 'stopping beside it establishes an orbit', 'the transfer completes',
  'the transfer refills the energy', 'the transfer repairs all systems', 'leaving during the transfer aborts it',
];
const CENTER = 2; // The starbase centre is object 2 (asm 6129-6134)
const isStarbase = o => o.active && o.kind.startsWith('starbase');

/** Beside the starbase, just below the crosshairs, with something to repair */
async function arriveBeside(game) {
  await game.set({
    newVelocity: 0, velocityLo: 0, energyHi: 0x12, energyLo: 0x34, subsystemDamage: { 3: 1, 4: 2 },
    objects: { [CENTER]: { x: 150, y: 20, z: 900 } },
  });
  return game.step(1);
}

/** The player's part: steer until the starbase sits on the crosshairs, close in, stop */
async function approach(game) {
  await game.press('4'); // 8 KM a frame
  let state = await game.until(s => s.objects[CENTER].z < 480, 300);
  if (!state) return null;
  await game.press('0');
  for (let tries = 0; tries < 80; tries++) {
    const base = state.objects[CENTER];
    if (state.message === 'ORBIT ESTABLISHED') return state;
    if (base.column > 84) state = await game.hold('ArrowRight', 1);
    else if (base.column < 76) state = await game.hold('ArrowLeft', 1);
    else if (base.row > 44) state = await game.hold('ArrowUp', 1);
    else if (base.row < 34) state = await game.hold('ArrowDown', 1);
    else state = await game.step(1);
  }
  return state;
}

export async function run(game) {
  const start = await game.start();
  const arrived = await warpTo(game, nearestSector(start, c => c === 5 || c >= 0x80));
  if (!arrived) throw new Error('The warp to the starbase sector did not finish');
  const state = await game.step(260);
  await game.screenshot('arrival');
  if (!game.expect(THERE, state.objects.slice(0, 3).every(isStarbase), state.objects.slice(0, 3))) {
    game.cannotCheck(REST, THERE);
    return;
  }

  const beside = await arriveBeside(game);
  const base = beside.objects[CENTER];
  const picture = await game.picture();
  game.expect(REST[0], picture.drawnCells(around(base, 24)) >= 20, base);

  const orbit = await approach(game);
  await game.screenshot('orbit');
  if (!game.expect(REST[1], orbit?.message === 'ORBIT ESTABLISHED', { message: orbit?.message, base: orbit?.objects[CENTER] })) {
    game.cannotCheck(REST.slice(2), REST[1]);
    return;
  }
  const full = await game.until(s => s.message === 'TRANSFER COMPLETE', 1500);
  await game.screenshot('transfer');
  if (game.expect(REST[2], full !== null)) {
    game.expect(REST[3], isAbout(full.energy, 9999, 1), full.energy);
    game.expect(REST[4], full.damage.every(d => d === 0), full.damage);
  } else {
    game.cannotCheck(REST.slice(3, 5), REST[2]);
  }

  // Dock again and leave half way
  await game.press('9');
  await game.step(30);
  await arriveBeside(game);
  if ((await approach(game))?.message !== 'ORBIT ESTABLISHED') {
    game.cannotCheck(REST[5], 'the second docking did not establish an orbit');
    return;
  }
  await game.step(120);
  await game.press('9');
  const left = await game.until(s => s.message === 'DOCKING ABORTED', 60);
  game.expect(REST[5], left !== null && left.energy < 9000, left?.energy);
}
