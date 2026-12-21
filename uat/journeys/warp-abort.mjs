import { isAbout, nearestSector, selectSector } from '../lib/play.mjs';

export const name = 'warp-abort';
export const stage = 1;

export async function run(game) {
  const start = await game.start();
  await selectSector(game, nearestSector(start, c => c === 0));
  await game.press('f');

  const engage = async () => {
    await game.press('h');
    const state = await game.step(100);
    if (state.warp !== 'engaged') throw new Error(`Expected to be in the warp, but it is '${state.warp}'`);
    return state;
  };

  // The port's own addition: the original ignores the trigger here (asm 6503)
  let before = await engage();
  let after = await game.press('Space');
  game.expect('Space aborts a warp', after.warp === 'off' && after.message === 'HYPERWARP ABORTED', [after.warp, after.message]);
  game.expect('an abort costs 100 energy and fires nothing',
    isAbout(before.energy - after.energy, 100, 1) && !after.objects[3].active,
    { cost: before.energy - after.energy, slot3: after.objects[3] });
  after = await game.step(260);
  game.expect('the ship stops where it was', after.speed === 0 && after.sector === start.sector, [after.speed, after.sector]);

  // KEYBOARD, asm 7198-7200
  before = await engage();
  after = await game.press('5');
  game.expect('a speed key aborts a warp', after.warp === 'off' && after.message === 'HYPERWARP ABORTED', [after.warp, after.message]);
  after = await game.step(300);
  game.expect('a speed key does not leave the warp stuck', after.warp === 'off', { warp: after.warp, speed: after.speed });
}
