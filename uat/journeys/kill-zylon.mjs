import { around } from '../driver.mjs';
import { inSights, keepCalm, placeZylon, shootDown } from '../lib/play.mjs';

export const name = 'kill-zylon';
export const stage = 1;
export const looks = 'both';

const AFTERMATH = [
  'a kill counts one kill', 'a kill scores 6', 'a kill takes one ship off the chart', 'the explosion can be seen',
];

export async function run(game) {
  await game.start();
  await game.press('0');
  await game.step(1);
  await keepCalm(game, { kind: 'torpedo' });
  await game.step(1);
  const empty = await game.picture(); // Nothing moves while the ship is at rest
  await placeZylon(game, inSights(await game.state()));
  const before = await game.step(1);
  const intact = await game.picture();
  await game.screenshot('target');
  const ship = intact.changedCells(empty, around(before.objects[0]));
  game.expect('the Zylon can be seen', ship >= 6, { cells: ship, zylon: before.objects[0] });

  const hit = await shootDown(game);
  if (game.expect('a torpedo in line with a Zylon destroys it', hit !== null)) {
    game.expect(AFTERMATH[0], hit.kills === before.kills + 1, hit.kills);
    game.expect(AFTERMATH[1], hit.score === before.score + 6, hit.score);
    game.expect(AFTERMATH[2], hit.chart[hit.sector] === 0 && hit.zylonsLeft === before.zylonsLeft - 1,
      { sector: hit.chart[hit.sector], left: [before.zylonsLeft, hit.zylonsLeft] });
    await game.step(12);
    const cells = (await game.picture()).changedCells(empty, around(before.objects[0], 40));
    await game.screenshot('explosion');
    game.expect(AFTERMATH[3], cells >= 8, cells);
    game.expect('the Zylon is gone', !(await game.step(150)).objects[0].active);
  } else {
    game.cannotCheck([...AFTERMATH, 'the Zylon is gone'], 'a torpedo in line with a Zylon destroys it');
  }

  // COLLISION, asm 7022-7025: shooting down a torpedo only explodes it
  await keepCalm(game);
  await game.step(260);
  const quiet = await game.state();
  await game.set({ zylonTorpedoLife: 60, objects: { 2: { kind: 'torpedo', ...inSights(quiet), vx: 0, vy: 0, vz: 0 } } });
  const shot = await shootDown(game);
  const label = 'shooting down a Zylon torpedo is not a kill';
  if (shot) {
    game.expect(label, shot.kills === quiet.kills && shot.score === quiet.score,
      { kills: [quiet.kills, shot.kills], score: [quiet.score, shot.score] });
  } else {
    game.cannotCheck(label, 'our torpedo did not hit the Zylon torpedo');
  }
}
