import { expectOutcomeShown, inSights, nearestSector, placeZylon, shootDown } from '../lib/play.mjs';

export const name = 'winning';
export const stage = 1;
export const looks = 'both';

export async function run(game) {
  const start = await game.start();
  await game.press('0');
  const starbase = nearestSector(start, c => c === 5 || c >= 0x80);
  const chart = Object.fromEntries(start.chart.map((c, i) => [i, i === starbase ? c : 0]));
  await game.set({ galaxyMap: chart });
  await placeZylon(game, inSights(start));
  const last = await game.step(1);
  if (last.zylonsLeft !== 1 || last.over) throw new Error('Could not arrange a mission with one Zylon left');

  const before = await game.picture();
  const hit = await shootDown(game);
  if (!hit) throw new Error('The torpedo missed the last Zylon');
  // Task 2 and COLLISION, asm 7069-7079: at once, not at the next chart update
  game.expect('destroying the last Zylon ends the mission at once', hit.over, { zylonsLeft: hit.zylonsLeft });
  game.expect('the reason is recorded as complete', hit.result === 'complete', hit.result);
  await expectOutcomeShown(game, before);
}
