import { expectOutcomeShown, nearestSector, selectSector } from '../lib/play.mjs';

export const name = 'escape';
export const stage = 1;
export const looks = 'both';

export async function run(game) {
  const start = await game.start();
  const before = await game.picture();
  let state = await game.press('Escape');
  game.expect('Escape ends the mission', state.over, state.over);
  game.expect('the reason is recorded as aborted', state.result === 'aborted', state.result);
  await expectOutcomeShown(game, before);

  await game.start();
  await selectSector(game, nearestSector(start, c => c === 0));
  await game.press('f');
  await game.press('h');
  const warping = await game.step(150);
  if (warping.warp !== 'engaged') throw new Error(`Expected to be in the warp, but it is '${warping.warp}'`);
  await game.press('Escape');
  state = await game.step(300);
  game.expect('Escape during a warp ends the mission and the warp',
    state.over && state.warp === 'off' && state.speed === 0, { over: state.over, warp: state.warp, speed: state.speed });
}
