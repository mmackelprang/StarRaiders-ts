import { faceAttacker, keepCalm } from '../lib/play.mjs';

export const name = 'pace';
export const stage = 1;
export const looks = 'both';

/** Frames of 1/60 second that a game step takes on average */
async function pace(game, steps) {
  const before = await game.clock();
  await game.step(steps);
  return (await game.clock() - before) / steps;
}

async function steering(game, keys, steps) {
  for (const key of keys) await game.page.keyboard.down(key);
  await game.step(1);
  const frames = await pace(game, steps);
  for (const key of keys) await game.page.keyboard.up(key);
  await game.step(1);
  return frames;
}

/** The original gets slower the more it has to do. Expected values: averages of the ROM in an emulator */
export async function run(game) {
  await game.start();
  await game.press('0');
  await game.press('s');
  await keepCalm(game, { kind: 'torpedo' });
  await game.step(60);
  const expectPace = (what, frames, from, to) => game.expect(`${what}: a step takes ${from} to ${to} frames`, frames >= from && frames <= to, frames);

  expectPace('front view', await pace(game, 100), 1, 1.15);
  expectPace('steering on one axis', await steering(game, ['ArrowLeft'], 50), 1.15, 1.4);
  expectPace('steering on two axes', await steering(game, ['ArrowLeft', 'ArrowUp'], 50), 1.35, 1.6);

  await faceAttacker(game);
  if (!await game.until(s => s.exploding, 600)) throw new Error('The Zylon did not hit');
  await game.set({ galaxyMap: { [(await game.state()).sector]: 0 }, objects: { 0: { z: 0 }, 1: { z: 0 } } });
  await keepCalm(game, { kind: 'torpedo' });
  expectPace('explosion', await pace(game, 60), 1.7, 3.5);

  await game.step(120);
  const quiet = await game.clock();
  await game.press('c');
  const drawn = await game.clock() - quiet;
  game.expect('drawing the view anew takes about 3 frames more', drawn >= 4 && drawn <= 7, drawn);

  await game.press('g');
  await game.step(10);
  expectPace('Galactic Chart', await pace(game, 60), 1, 1.05);
}
