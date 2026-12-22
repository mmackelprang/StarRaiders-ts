import { expectOutcomeShown, keepCalm } from '../lib/play.mjs';

export const name = 'energy-out';
export const stage = 1;
export const looks = 'both';

export async function run(game) {
  await game.start();
  await game.press('0');
  await keepCalm(game);
  await game.step(40);
  await game.set({ energyHi: 0, energyLo: 0x15 });
  const before = await game.picture();
  const first = await game.press('Space');
  game.expect('the ship flies on with 5 energy left', !first.over && first.energy === 5, first.energy);
  const last = await game.press('Space');
  game.expect('running out of energy ends the mission', last.over, last.energy);
  game.expect('the readout stops at zero', last.energy === 0, last.energyDigits);
  game.expect('the reason is recorded as energy', last.result === 'energy', last.result);
  await expectOutcomeShown(game, before);
}
