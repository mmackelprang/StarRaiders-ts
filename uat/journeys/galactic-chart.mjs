import { nearestSector, selectSector } from '../lib/play.mjs';

export const name = 'galactic-chart';
export const stage = 2;
export const looks = 'both';

const RADIO = 5;
const line = row => ({ top: 16 + 160 + row * 8, height: 8 });
const ENERGY = { ...line(0), left: 96, width: 32 };
const TARGETS = { ...line(1), left: 64, width: 8 };
const LETTERS = { ...line(1), left: 104, width: 48 };
const DATE = { ...line(2), left: 80, width: 40 };
const cellOf = sector => ({ left: 16 + (sector & 15) * 8, top: 32 + (sector >> 4) * 16, width: 8, height: 16 });

export async function run(game) {
  const start = await game.start();
  await game.press('0');
  await game.press('g');
  const before = await game.picture();
  await selectSector(game, nearestSector(start, c => c >= 2 && c <= 4));
  const after = await game.picture();
  await game.screenshot('target');
  game.expect('choosing a sector shows its warp energy and its targets',
    after.changedCells(before, ENERGY) >= 3 && after.changedCells(before, TARGETS) >= 3);
  await game.step(41 * 9);
  game.expect('the star date runs', (await game.picture()).changedCells(after, DATE) >= 3);

  const empty = start.chart.findIndex((c, i) => c === 0 && i > 20 && i !== start.sector);
  const calm = await game.picture();
  await game.set({ galaxyMap: { [empty]: 3 } });
  await game.step(1);
  const news = await game.picture();
  game.expect('a unit that arrives in a sector appears at once', news.changedCells(calm, cellOf(empty)) >= 6);
  await game.set({ subsystemDamage: { [RADIO]: 2 }, galaxyMap: { [empty]: 0 } });
  await game.step(1);
  const deaf = await game.picture();
  await game.screenshot('radio-destroyed');
  game.expect('with a destroyed radio the chart keeps its old contents', deaf.changedCells(news, cellOf(empty)) === 0);
  game.expect('the letter of the radio changes colour', deaf.changedCells(news, LETTERS) >= 3);
}
