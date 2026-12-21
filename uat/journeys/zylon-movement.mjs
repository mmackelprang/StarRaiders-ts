import { LAYOUT } from '../driver.mjs';
import { sectorAt } from '../lib/play.mjs';

export const name = 'zylon-movement';
export const stage = 1;

const STARBASE = sectorAt(12, 7);
/** Pairs of ships, far from the starbase and from each other. Pairs nearly always move (asm 11485) */
const GROUPS = [sectorAt(1, 1), sectorAt(14, 2)];

const groups = chart => chart.flatMap((ships, sector) => (ships >= 1 && ships <= 4 ? [{ sector, ships }] : []));
const steps = (a, b) => Math.max(Math.abs((a & 15) - (b & 15)), Math.abs((a >> 4) - (b >> 4)));
/** The ROM's distance: columns plus rows (asm 9029-9054) */
const distance = sector => Math.abs((sector & 15) - (STARBASE & 15)) + Math.abs((sector >> 4) - (STARBASE >> 4));
const totalDistance = list => list.reduce((sum, g) => sum + g.ships * distance(g.sector), 0);

/** Zylon groups hunt the starbases (FLUSHGAMELOOP, asm 8883-9095) */
export async function run(game) {
  const start = await game.start();
  await game.press('0');
  await game.set({
    galaxyMap: Object.fromEntries(start.chart.map((_, sector) =>
      [sector, sector === STARBASE ? 5 : GROUPS.includes(sector) ? 2 : 0])),
  });
  await game.press('g');
  const arranged = await game.step(100);
  const hasMoved = s => JSON.stringify(s.chart) !== JSON.stringify(arranged.chart);
  const before = await game.picture();
  await game.screenshot('before');

  // The timer starts at 99 clock ticks of 41 frames, and the first target is picked at once (asm 8513, 8939-8954)
  let moved = await game.until(hasMoved, 4300, 41);
  game.expect('the first groups set out after about 70 seconds', moved !== null, groups((await game.state()).chart));

  // Later ones: skip the waiting, not the moving
  for (let i = 0; i < 10 && !moved; i++) {
    await game.set({ zylonUnitTimer: 0 });
    moved = await game.until(hasMoved, 42);
  }
  const rest = ['the groups come closer to a starbase', 'a group moves one sector at a time',
    'a group moves as a whole', 'the chart shows the movement'];
  if (!moved) {
    game.expect(rest[0], false, 'nothing moved in ten turns');
    game.cannotCheck(rest.slice(1), rest[0]);
    return;
  }
  const old = groups(arranged.chart);
  const now = groups(moved.chart);
  game.expect(rest[0], totalDistance(now) < totalDistance(old), { old, now });
  game.expect(rest[1], now.every(g => old.some(o => steps(o.sector, g.sector) <= 1)), { old, now });
  game.expect(rest[2], now.length === old.length && now.every(g => g.ships === 2), { old, now });

  // Our own sector flashes with the frame counter
  await game.step((arranged.tick - moved.tick + 256) % 8);
  const changed = (await game.picture()).changedCells(before, { top: LAYOUT.spaceTop, height: LAYOUT.spaceHeight });
  await game.screenshot('after');
  game.expect(rest[3], changed >= 6, `${changed} cells`);
}
