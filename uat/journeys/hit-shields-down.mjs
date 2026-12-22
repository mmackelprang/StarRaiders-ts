import { expectOutcomeShown, faceAttacker, isAbout } from '../lib/play.mjs';

export const name = 'hit-shields-down';
export const stage = 1;
export const looks = 'both';

export async function run(game) {
  await game.start();
  await game.press('0');
  await faceAttacker(game);

  const before = await game.picture();
  const end = await game.until(s => s.over, 600);
  const after = ['the outcome is shown on the screen', 'the reason is recorded as destroyed', 'the engines no longer respond', 'the torpedoes no longer respond'];
  if (!game.expect('a hit without shields ends the mission', end !== null)) {
    game.cannotCheck(after, 'a hit without shields ends the mission');
    return;
  }
  await game.step(30);
  game.expect(after[1], end.result === 'destroyed', end.result);

  await game.press('9');
  const { speed } = await game.step(10);
  game.expect(after[2], speed === 0, speed);

  // The end screen ignores Space for its first 60 frames; these presses fall inside them
  const last = await game.state();
  const fired = await game.press('Space');
  game.expect(after[3], isAbout(last.energy, fired.energy, 1) && !fired.objects[3].active,
    { energy: [last.energy, fired.energy], torpedo: fired.objects[3] });
  await expectOutcomeShown(game, before);
}
