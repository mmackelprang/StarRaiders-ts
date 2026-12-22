import { isAbout, placeZylon, warpTo } from '../lib/play.mjs';

export const name = 'homing';
export const stage = 2;
export const looks = 'both';

/** In the crosshairs and in range, but about 700 KM beside and above the path of a torpedo from the left */
const TARGET = { x: 450, y: 400, z: 2600 };
/** The lock-on marks of the attack computer in the 160x224 layout */
const BOX = { left: 118, top: 154, width: 32, height: 38 };

/** Wait until earlier torpedoes are gone and both barrels are loaded, with no Zylon around to shoot at us */
async function clear(game) {
  const { sector } = await game.state();
  await game.set({ galaxyMap: { [sector]: 0 }, objects: { 0: { z: 0 }, 1: { z: 0 }, 2: { z: 0 } } });
  await game.step(260);
}

/** Keep a target in place until the attack computer, redrawn every 11 game steps, is locked on */
async function aim(game, target = TARGET, steps = 30) {
  await clear(game);
  for (let i = 0; i < steps / 5; i++) {
    await placeZylon(game, target);
    await game.step(5);
  }
  await placeZylon(game, target);
  return game.state();
}

const cost = (before, after) => before.energy - after.energy;

export async function run(game) {
  await game.start();
  await game.press('0');
  await game.press('f');
  if (!(await game.state()).computerOn) await game.press('c');
  // Leaves the left barrel for the next shot
  while ((await game.state()).nextBarrel !== 'left') await game.press('Space');

  let before = await aim(game);
  const locked = await game.picture();
  await game.screenshot('locked');
  await game.page.keyboard.press('Space'); // Down and up again before the next game step
  let after = await game.step(3);
  game.expect('a tap within one game step fires one torpedo at full lock-on', isAbout(cost(before, after), 10, 1), cost(before, after));
  await game.step(3);
  await game.screenshot('steered');
  let hit = await game.until(s => s.exploding, 60);
  game.expect('a torpedo fired at full lock-on follows its target and hits', hit?.kills === before.kills + 1, hit?.kills);

  // The torpedo keeps its speed, and its place then marks the target of a warp
  const goal = hit ? (hit.sector + 17) & 127 : 0;
  await clear(game);
  await game.set({ galaxyMap: { [goal]: 0 } });
  const arrived = await warpTo(game, goal);
  game.expect('a warp after the fight, without steering, arrives in the chosen sector', arrived?.sector === goal, { goal, arrived: arrived?.sector });

  await aim(game);
  await game.press('c');
  await game.press('c'); // Lock-on starts anew
  await placeZylon(game, TARGET);
  const unlocked = await game.picture();
  const marks = locked.changedCells(unlocked, BOX);
  game.expect('the marks of a full lock-on can be seen', marks >= 6, marks);

  while ((await game.state()).nextBarrel !== 'left') await game.press('Space');
  await clear(game);
  before = await game.state();
  await game.press('c');
  await game.press('c');
  await placeZylon(game, TARGET);
  after = await game.hold('Space', 5);
  game.expect('without lock-on a held trigger fires one torpedo', isAbout(cost(before, after), 10, 1), cost(before, after));
  hit = await game.until(s => s.exploding, 60);
  game.expect('without lock-on it flies straight and misses', hit === null && after.objects[3].x === -256, after.objects[3]);

  const triggers = {
    Space: steps => game.hold('Space', steps),
    'the main button of a gamepad': async steps => {
      await game.gamepad({ buttons: [0] });
      const state = await game.step(steps);
      await game.gamepad(null);
      return state;
    },
  };
  for (const [what, hold] of Object.entries(triggers)) {
    before = await aim(game);
    after = await hold(2);
    const flying = after.objects.slice(3).filter(t => t.active).length;
    game.expect(`${what} held for two game steps fires both barrels at full lock-on`,
      flying === 2 && isAbout(cost(before, after), 20, 1), { flying, cost: cost(before, after) });
    await game.step(5);
    await game.screenshot(what === 'Space' ? 'both' : 'both-gamepad');
    hit = await game.until(s => s.exploding, 60);
    game.expect(`the torpedoes fired with ${what} hit`, hit?.kills === before.kills + 1, hit?.kills);

    before = await aim(game);
    after = await hold(1);
    after = await game.step(3);
    game.expect(`${what} released after one game step fires one`, isAbout(cost(before, after), 10, 1), cost(before, after));
  }

  before = await aim(game);
  after = await game.hold('Space', 40);
  game.expect('holding Space longer fires no third torpedo', isAbout(cost(before, after), 20, 2), cost(before, after));

  before = await aim(game);
  await game.page.keyboard.down('Space');
  await game.step(1);
  await game.page.keyboard.press('a');
  after = await game.step(3);
  await game.page.keyboard.up('Space');
  game.expect('changing to the aft view cancels the second torpedo', isAbout(cost(before, after), 10, 1), cost(before, after));

  await aim(game, { ...TARGET, z: -2600 }, 40);
  before = await game.state();
  after = await game.hold('Space', 4);
  game.expect('the aft view has no lock-on: one torpedo, flying straight',
    isAbout(cost(before, after), 10, 1) && after.objects.slice(3).filter(t => t.active).every(t => Math.abs(t.x) === 256),
    { cost: cost(before, after), torpedoes: after.objects.slice(3) });
}
