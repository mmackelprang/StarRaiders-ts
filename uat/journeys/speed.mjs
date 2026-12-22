import { isAbout, keepCalm, placeZylon } from '../lib/play.mjs';

export const name = 'speed';
export const stage = 1;

// VELOCITYTAB and DRAINRATETAB, asm 10497 and 10532
const SPEEDS = [0, 1, 2, 4, 8, 16, 32, 64, 96, 112];
const DRAIN = [0, 4, 6, 8, 10, 12, 14, 30, 45, 60];
const LIFE_SUPPORT = 1;

export async function run(game) {
  await game.start();
  await keepCalm(game, { kind: 'torpedo' });
  for (const key of [9, 1, 2, 3, 4, 5, 6, 7, 8, 0]) {
    await game.press(String(key));
    const state = await game.step(130); // The ship gains or loses 1 a frame
    game.expect(`speed key ${key} settles at ${SPEEDS[key]}`, state.speed === SPEEDS[key], state.speed);
  }

  for (const key of [0, 6, 9]) {
    await game.press(String(key));
    const before = await game.step(130);
    const after = await game.step(512);
    const used = before.energy - after.energy;
    const expected = 2 * (DRAIN[key] + LIFE_SUPPORT);
    game.expect(`speed ${key} uses about ${expected} energy in 512 frames`, isAbout(used, expected), used);
  }

  await game.press('6');
  await game.step(130);
  await placeZylon(game, { x: 0, y: 0, z: 6000 });
  await game.set({ newVelocity: 32, velocityLo: 32 });
  const before = await game.state();
  const after = await game.step(20);
  const moved = before.objects[0].z - after.objects[0].z;
  game.expect('flying forward brings things ahead closer', isAbout(moved, 20 * 32, 20), moved);
}
