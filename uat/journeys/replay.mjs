import { faceAttacker } from '../lib/play.mjs';

export const name = 'replay';
export const stage = 1;

const BACK = 'Space after the end returns to the title screen';
const REST = ['holding that Space does not start a mission', 'a fresh Space starts a new mission', 'the new mission starts clean'];

export async function run(game) {
  // Leave as much behind as possible: a kill count, a warp marker, shields, then a violent end
  await game.start({ level: 'pilot' });
  await game.press('0');
  await game.set({ killCount: 9, score: 77, subsystemDamage: { 3: 2 } });
  await game.press('c');
  await faceAttacker(game);
  if (!await game.until(s => s.over, 900)) throw new Error('The mission did not end');

  const early = await game.press('Space');
  game.expect('Space right after the end is ignored', early.screen !== 'title', early.screen);
  await game.step(90);
  await game.screenshot('end');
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
    game.cannotCheck(REST[2], REST[1]);
    return;
  }
  const { energy, kills, score, damage, warp, result, view, message, computerOn, objects } = again;
  game.expect(REST[2],
    energy === 9999 && kills === 0 && score === 0 && damage.every(d => d === 0) && warp === 'off' && result === null &&
    view === 'front' && message === 'FRONT VIEW' && !computerOn && objects.every(o => !o.active),
    { energy, kills, score, damage, warp, result, view, message, computerOn, objects });
}
