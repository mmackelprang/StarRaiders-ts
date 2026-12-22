import { LAYOUT } from '../driver.mjs';
import { keepCalm } from '../lib/play.mjs';

export const name = 'status-bar';
export const stage = 1;
export const looks = 'both';

const STATUS_BAR = { top: LAYOUT.spaceTop + LAYOUT.spaceHeight };
/** One value at a time, so that whatever changes in the status bar shows that value */
const VALUES = [
  ['velocity', { velocityLo: 64, newVelocity: 64 }],
  ['kill count', { killCount: 38 }],
  ['energy', { energyHi: 0x12, energyLo: 0x34 }],
];

export async function run(game) {
  await game.start();
  await game.press('0');
  await keepCalm(game);
  await game.step(100);
  const look = async values => {
    // No energy use falls into this frame, unless it is set
    await game.set({ energyCount: 0, count256: 1, ...values });
    await game.step(1);
    return game.picture();
  };

  let before = await look({});
  const idle = (await look({})).changedCells(before, STATUS_BAR);
  game.expect('the status bar stands still while nothing changes', idle === 0, `${idle} cells`);
  for (const [what, values] of VALUES) {
    const after = await look(values);
    const changed = after.changedCells(before, STATUS_BAR);
    game.expect(`the status bar shows a change of the ${what}`, changed >= 6, `${changed} cells`);
    before = after;
  }
}
