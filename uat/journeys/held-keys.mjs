import { keepCalm, placeZylon } from '../lib/play.mjs';

export const name = 'held-keys';
export const stage = 1;

export async function run(game) {
  await game.start();
  await game.press('0');
  await keepCalm(game);

  // A second "down" without an "up" is what the browser sends when a held key repeats
  const seen = [];
  for (let i = 0; i < 6; i++) {
    await game.page.keyboard.down('s');
    seen.push((await game.step(3)).shieldsOn);
  }
  await game.page.keyboard.up('s');
  game.expect('holding S switches the shields once', seen.every(Boolean), seen);

  // Windows and tabs that lose the focus never hear that the key was released
  await game.page.keyboard.down('ArrowLeft');
  await game.step(2);
  await game.page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await placeZylon(game, { x: 0, y: 0, z: 4000 });
  const { objects: [target] } = await game.step(20);
  await game.page.keyboard.up('ArrowLeft');
  game.expect('the ship stops turning when the window loses the focus', Math.abs(target.x) < 20, target.x);
}
