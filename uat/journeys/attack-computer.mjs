import { endFight, inSights, keepCalm, placeZylon, shootDown } from '../lib/play.mjs';

export const name = 'attack-computer';
export const stage = 2;
export const looks = 'both';

const COMPUTER = 3;
/** In the 160x224 layout: the lines of the crosshairs and the box at the lower right */
const CROSSHAIRS = { left: 60, top: 94, width: 42, height: 46 };
const BOX = { left: 118, top: 154, width: 32, height: 38 };

export async function run(game) {
  await game.start();
  await game.press('0');
  await keepCalm(game);
  await game.step(30);
  if (!(await game.state()).computerOn) await game.press('c');
  const on = await game.picture();
  await game.press('c');
  const off = await game.picture();
  await game.press('c');
  const again = await game.picture();
  const cells = { crosshairs: on.changedCells(off, CROSSHAIRS), box: on.changedCells(off, BOX) };
  game.expect('C shows and hides the crosshairs and the attack computer', cells.crosshairs >= 40 && cells.box >= 80, cells);
  game.expect('C brings the same lines back', again.changedCells(on, BOX) <= 8, again.changedCells(on, BOX));

  await placeZylon(game, inSights(await game.state(), 2816));
  const target = await game.step(18); // It is redrawn every 11 game steps
  const blip = await game.picture();
  await game.screenshot('blip');
  game.expect('a target ahead shows as a blip in the box', blip.changedCells(again, BOX) >= 8, blip.changedCells(again, BOX));
  const { column, row } = target.objects[0];
  game.expect('a ship in line with a torpedo stands in the crosshairs', Math.abs(column - 80) <= 12 && Math.abs(row - 50) <= 12, { column, row });
  game.expect('a torpedo hits it there', await shootDown(game) !== null);

  await endFight(game);
  await keepCalm(game);
  await game.step(200);
  await game.set({ subsystemDamage: { [COMPUTER]: 2 } });
  await game.step(3);
  const destroyed = await game.picture();
  await game.screenshot('destroyed');
  const left = destroyed.changedCells(off, BOX);
  game.expect('a destroyed computer shows no lines', left <= 8, left);
}
