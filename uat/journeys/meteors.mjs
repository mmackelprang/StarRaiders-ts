import { around } from '../driver.mjs';

export const name = 'meteors';
export const stage = 2;
export const meteors = true;
export const looks = 'both';

const isMeteor = s => s.objects[2].active && s.objects[2].kind === 'meteor';
/** In view, and not at its edge */
const isClear = ({ column, row }) => column > 20 && column < 140 && row > 15 && row < 80;

/** Meteors drift through a sector now and then (asm 5609-5637) */
export async function run(game) {
  await game.start();
  await game.press('0');
  await game.press('s');
  let state = await game.until(isMeteor, 3000, 1);
  if (!game.expect('a meteor comes to an empty sector', state !== null)) {
    game.cannotCheck(['it drifts closer', 'it can be seen', 'a hit costs 100 energy', 'shooting one is not a kill'], 'a meteor comes to an empty sector');
    return;
  }
  const { z } = state.objects[2];
  // In the middle of the view: out of sight, another one can take its place at any time (asm 5614-5622)
  await game.set({ objects: { 2: { x: 300, y: 200 } } });
  const later = await game.step(10);
  game.expect('it drifts closer', z > 3000 && later.objects[2].z === z - 80, [z, later.objects[2].z]);

  await game.set({ objects: { 2: { x: 300, y: 200, z: 1500 } } });
  state = await game.step(1);
  if (!isClear(state.objects[2])) throw new Error('The meteor is not in view');
  const picture = await game.picture();
  await game.screenshot('meteor');
  await game.set({ objects: { 2: { x: 900 } } });
  await game.step(1);
  const cells = (await game.picture()).changedCells(picture, around(state.objects[2]));
  game.expect('it can be seen', cells >= 6, cells);

  await game.set({ objects: { 2: { x: 0, y: 0, z: 300 } } });
  const hit = await game.moment(s => s.exploding, 60);
  game.expect('a hit costs 100 energy', hit !== null && !hit.after.over && hit.before.energy - hit.after.energy >= 100,
    [hit?.before.energy, hit?.after.energy]);
  await game.step(260);

  state = await game.until(isMeteor, 3000, 1);
  if (!state) throw new Error('No second meteor came');
  await game.set({ objects: { 2: { x: state.nextBarrel === 'right' ? 256 : -256, y: -256, z: 1800 } } });
  await game.press('Space');
  const shot = await game.until(s => s.exploding, 60);
  game.expect('shooting one is not a kill', shot !== null && shot.kills === 0 && !shot.objects[2].active, shot?.kills);
}
