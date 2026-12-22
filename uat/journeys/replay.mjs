import { faceAttacker, nearestSector, warpTo } from '../lib/play.mjs';

export const name = 'replay';
export const stage = 1;

const BACK = 'Space after the end returns to the title screen';
const REST = ['holding that Space does not start a mission', 'a fresh Space starts a new mission',
  'the new mission starts like the first', 'its first torpedo is like the first', 'its first seconds are like the first'];

/** Everything but the chart, which is different every time */
const comparable = ({ chart, starbases, ...rest }) => rest;

/** A mission's first moments: the same three looks whenever it begins like a fresh one */
async function beginning(game, first) {
  const looks = [first, await game.press('Space'), await game.step(300)];
  return looks.map(comparable);
}

const differences = (a, b) => Object.fromEntries(Object.keys(a)
  .filter(key => JSON.stringify(a[key]) !== JSON.stringify(b[key]))
  .map(key => [key, { first: a[key], again: b[key] }]));

/** Leave as much behind as possible, just before the end: ending a mission itself clears some of it */
async function makeAMess(game) {
  const start = await game.state();
  if (!await warpTo(game, nearestSector(start, c => c === 0))) throw new Error('The warp did not finish');
  await game.press('g');
  await game.hold('ArrowDown', 30);
  // Two shots, three with the one before: the next would come from the other side
  for (const key of ['a', 's', 'c', 't', 'Space', 'Space']) await game.press(key);
  await game.hold('ArrowRight', 5);
  await game.press('f');
  await faceAttacker(game);
  if (!await game.until(s => s.exploding, 600)) throw new Error('The Zylon did not hit');
  await game.set({ killCount: 9, score: 77, subsystemDamage: { 3: 2, 5: 1 } });
  await game.press('a');
  await game.press('9');
  const mess = await game.step(40);

  // Anything still clean here would not show whether a new mission resets it
  const clean = Object.entries({
    energy: mess.energy === start.energy, sector: mess.sector === start.sector, view: mess.view === start.view,
    warpMarker: JSON.stringify(mess.warpMarker) === JSON.stringify(start.warpMarker),
    speed: mess.speed === start.speed, targetSpeed: mess.targetSpeed === start.targetSpeed,
    shieldsOn: !mess.shieldsOn, computerOn: !mess.computerOn, trackingOn: !mess.trackingOn,
    warpEnergy: mess.warpEnergy === start.warpEnergy, exploding: !mess.exploding,
  }).filter(([, isClean]) => isClean).map(([field]) => field);
  if (clean.length) throw new Error(`Could not dirty ${clean.join(', ')}`);
}

export async function run(game) {
  const first = await beginning(game, await game.start());
  await makeAMess(game);
  const end = await game.press('Escape');
  if (!end.over) throw new Error('The mission did not end');

  const early = await game.press('Space');
  game.expect('Space right after the end is ignored', early.screen !== 'title', early.screen);
  await game.step(90);
  await game.page.keyboard.down('Space');
  const back = await game.step(2);
  if (!game.expect(BACK, back.screen === 'title', back.screen)) {
    await game.page.keyboard.up('Space');
    game.cannotCheck(REST, BACK);
    return;
  }
  const held = await game.step(60);
  await game.page.keyboard.up('Space');
  game.expect(REST[0], held.screen === 'title', held.screen);
  await game.step(5);

  const again = await game.press('Space');
  if (!game.expect(REST[1], again.screen === 'playing' && !again.over, { screen: again.screen, over: again.over })) {
    game.cannotCheck(REST.slice(2), REST[1]);
    return;
  }
  (await beginning(game, again)).forEach((look, i) => {
    const changed = differences(first[i], look);
    game.expect(REST[i + 2], Object.keys(changed).length === 0, changed);
  });
}
