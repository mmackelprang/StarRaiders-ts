import { around } from '../driver.mjs';
import { isAbout, keepCalm } from '../lib/play.mjs';

export const name = 'firing';
export const stage = 1;
export const looks = 'both';

export async function run(game) {
  await game.start();
  await game.press('0');
  await keepCalm(game);
  await game.step(40);

  for (const [key, view, ahead] of [['f', 'front', 1], ['a', 'aft', -1]]) {
    await game.press(key);
    await keepCalm(game, { z: 7900 * ahead });
    await game.step(260); // Earlier torpedoes are gone
    const before = await game.state();
    const empty = await game.picture();
    game.expect(`${view}: no torpedo is left over`, !before.objects[3].active && !before.objects[4].active, before.objects);

    await game.press('Space');
    const first = await game.press('Space');
    const both = await game.step(8);
    const torpedoes = both.objects.slice(3);
    game.expect(`${view}: two presses launch two torpedoes, one from each barrel`,
      torpedoes.every(t => t.active) && torpedoes[0].x < 0 && torpedoes[1].x > 0, torpedoes);
    game.expect(`${view}: each torpedo costs 10 energy`, isAbout(before.energy - first.energy, 20, 1), before.energy - first.energy);

    const picture = await game.picture();
    await game.screenshot(view);
    const drawn = torpedoes.map(t => (t.column < 0 ? 0 : picture.changedCells(empty, around(t))));
    game.expect(`${view}: both torpedoes can be seen`, drawn.every(cells => cells >= 6), drawn);

    const later = await game.step(10);
    const travelled = later.objects.slice(3).map((t, i) => (t.z - torpedoes[i].z) * ahead);
    game.expect(`${view}: torpedoes fly away from the ship, 102 KM a frame`, travelled.every(d => d === 1020), travelled);

    const gone = await game.step(260);
    game.expect(`${view}: torpedoes expire`, !gone.objects[3].active && !gone.objects[4].active);
  }

  await game.press('f');
  let before = await game.state();
  let after = await game.hold('Space', 60);
  game.expect('holding Space fires once', isAbout(before.energy - after.energy, 10, 1), before.energy - after.energy);

  await game.step(260);
  before = await game.state();
  for (let i = 0; i < 6; i++) after = await game.press('Space');
  game.expect('hammering Space cannot fire faster than the barrels reload',
    isAbout(before.energy - after.energy, 20, 1), before.energy - after.energy);

  await game.step(260);
  await game.set({ subsystemDamage: { 0: 2 } });
  before = await game.state();
  after = await game.press('Space');
  game.expect('destroyed photon torpedoes do not fire', isAbout(before.energy, after.energy, 1), before.energy - after.energy);
}
