import { inSights, nearestSector, warpTo } from '../lib/play.mjs';

export const name = 'shoot-starbase';
export const stage = 1;
export const looks = 'both';

const THERE = 'a starbase is waiting in its sector';
const REST = ['a torpedo destroys the starbase', 'it disappears from the chart', 'it is not a kill, and costs 3 points', 'the game carries on'];

/** Your own starbase can be shot (COLLISION, asm 7035-7045) */
export async function run(game) {
  const start = await game.start();
  if (!await warpTo(game, nearestSector(start, c => c === 5 || c >= 0x80))) {
    throw new Error('The warp to the starbase sector did not finish');
  }
  await game.set({ score: 50 });
  const before = await game.step(260);
  if (!game.expect(THERE, before.objects[2].active && before.objects[2].kind === 'starbase center', before.objects[2])) {
    game.cannotCheck(REST, THERE);
    return;
  }
  await game.set({ objects: { 2: inSights(before) } });
  await game.press('Space');
  const impact = await game.moment(s => s.exploding, 80);
  await game.screenshot('explosion');
  if (!game.expect(REST[0], impact !== null)) {
    game.cannotCheck(REST.slice(1), REST[0]);
    return;
  }
  // The score also falls with time and energy use, so compare with the frame before
  const { before: last, after: hit } = impact;
  game.expect(REST[1], hit.chart[hit.sector] === 0 && hit.starbases === before.starbases - 1, hit.chart[hit.sector]);
  game.expect(REST[2], hit.kills === before.kills && hit.score === last.score - 3, { kills: hit.kills, score: [last.score, hit.score] });
  const after = await game.step(300);
  game.expect(REST[3], !after.over && !after.objects.slice(0, 3).some(o => o.active && o.kind.startsWith('starbase')), { over: after.over, objects: after.objects });
}
