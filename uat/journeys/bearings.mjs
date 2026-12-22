import { LAYOUT } from '../driver.mjs';
import { keepCalm, placeZylon } from '../lib/play.mjs';

export const name = 'bearings';
export const stage = 2;
export const looks = 'both';

const BAR = LAYOUT.spaceTop + LAYOUT.spaceHeight;
const value = (row, left, width) => ({ left, top: BAR + row * 8, width, height: 8 });
/** Where each look shows the values */
const PLACES = {
  classic: { THETA: value(1, 24, 24), PHI: value(1, 72, 24), RANGE: value(1, 120, 32), TARGET: value(0, 152, 8) },
  modern: { THETA: value(1, 16, 14), PHI: value(1, 56, 14), RANGE: value(1, 100, 16), TARGET: value(0, 144, 8) },
};

export async function run(game) {
  const { THETA, PHI, RANGE, TARGET } = PLACES[game.graphics];
  await game.start();
  await game.press('0');
  await keepCalm(game);
  await game.step(30);
  const look = async (x, y, z, slot = 0) => {
    await placeZylon(game, { x, y, z }, { slot });
    await game.step(2);
    return game.picture();
  };
  const middle = await look(0, 0, 4096);
  const right = await look(3000, 0, 4096);
  const above = await look(3000, 3000, 4096);
  const far = await look(3000, 3000, 9000);
  await game.screenshot('target');
  game.expect('theta follows a target to the side', right.changedCells(middle, THETA) >= 6 && right.changedCells(middle, PHI) === 0);
  game.expect('phi follows a target up', above.changedCells(right, PHI) >= 6);
  game.expect('the range follows its distance', far.changedCells(above, RANGE) >= 6);

  await placeZylon(game, { x: -3000, y: -3000, z: 9000 }, { slot: 1, count: 2 });
  await game.step(2);
  const first = await game.picture();
  await game.press('m');
  await game.step(2);
  const second = await game.picture();
  await game.screenshot('other-target');
  game.expect('M shows the bearings of the other target',
    second.changedCells(first, TARGET) >= 3 && second.changedCells(first, THETA) + second.changedCells(first, PHI) >= 3);
}
