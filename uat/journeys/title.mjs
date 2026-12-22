import { LEVELS } from '../driver.mjs';

export const name = 'title';
export const stage = 1;
export const looks = 'both';

export async function run(game) {
  await game.open();
  await game.screenshot('title');
  const title = await game.picture();
  game.expect('the title screen is drawn', title.drawnCells() > 300, title.drawnCells());

  for (const [i, level] of LEVELS.entries()) {
    const state = await game.start({ level });
    game.expect(`Right ${i} times then Space starts a ${level} mission`, state.level === i, state.level);
    // Level + 3 sectors each with 2, 3 and 4 ships, and with a starbase (asm 8515-8558)
    game.expect(`a ${level} mission has ${27 + 9 * i} Zylon ships and ${3 + i} starbases`,
      state.zylonsLeft === 27 + 9 * i && state.starbases === 3 + i, [state.zylonsLeft, state.starbases]);
  }

  await game.open();
  await game.press('ArrowLeft');
  let state = await game.press('Space');
  game.expect('Left goes from novice round to commander', state.level === 3, state.level);

  await game.open();
  state = await game.press('Enter');
  game.expect('Enter also starts a mission', state.screen === 'playing', state.screen);
  game.expect('a mission starts with full energy, no score and a populated chart',
    state.energy === 9999 && state.kills === 0 && state.score === 0 && !state.over && !state.paused &&
    state.view === 'front' && state.zylonsLeft > 0 && state.starbases >= 2,
    { energy: state.energy, kills: state.kills, score: state.score, zylons: state.zylonsLeft, starbases: state.starbases });

  // Nobody lets go of a key within one frame
  await game.open();
  state = await game.hold('Space', 6);
  game.expect('the Space press that starts the mission does not also fire',
    state.energy === 9999 && !state.objects[3].active, { energy: state.energy, torpedo: state.objects[3] });
}
