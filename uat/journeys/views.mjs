import { LAYOUT } from '../driver.mjs';

export const name = 'views';
export const stage = 1;

const VIEWS = [
  ['a', 'aft', 'AFT VIEW'],
  ['l', 'scan', 'LONG RANGE SCAN'],
  ['g', 'chart', 'GALACTIC CHART'],
  ['f', 'front', 'FRONT VIEW'],
];
const SPACE = { top: LAYOUT.spaceTop, height: LAYOUT.spaceHeight };
const TITLE_BAR = { top: 0, height: LAYOUT.spaceTop };
const STATUS_BAR = { top: LAYOUT.spaceTop + LAYOUT.spaceHeight };

export async function run(game) {
  await game.start();
  await game.press('0');
  let previous = await game.picture();

  for (const [key, view, message] of VIEWS) {
    await game.press(key);
    const state = await game.step(4);
    game.expect(`${key.toUpperCase()} opens the ${view} view`, state.view === view, state.view);
    game.expect(`the ${view} view is announced`, state.message === message, state.message);

    const picture = await game.picture();
    await game.screenshot(view);
    const drawn = {
      title: picture.drawnCells(TITLE_BAR),
      space: picture.drawnCells(SPACE),
      status: picture.drawnCells(STATUS_BAR),
      changed: picture.changedCells(previous, SPACE),
    };
    game.expect(`the ${view} view draws its message, contents and status`,
      // The chart shows its own readouts instead of the status bar
      drawn.title > 50 && drawn.space >= 4 && (drawn.status > 50 || view === 'chart'), drawn);
    game.expect(`the ${view} view looks different from the one before`, drawn.changed >= 4, drawn);
    previous = picture;
  }

  const state = await game.until(s => s.message === null, 300);
  game.expect('the message disappears by itself', state !== null);
}
