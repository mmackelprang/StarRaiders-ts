import { around } from '../driver.mjs';
import { hover, placeZylon } from '../lib/play.mjs';

export const name = 'long-range-scan';
export const stage = 2;
export const looks = 'both';

const SCAN = 4;
const SPACE = { top: 16, height: 192 };

export async function run(game) {
  await game.start();
  await game.press('0');
  await game.press('l');
  await placeZylon(game, { x: 4000, y: 0, z: 6000 });
  let { objects } = await game.step(2);
  const ahead = objects[0];
  await game.screenshot('ahead');
  game.expect('a ship ahead on the right is drawn above our ship, to the right', ahead.column > 80 && ahead.row < 46, ahead);
  const picture = await game.picture();
  await game.set({ objects: { 0: { z: 0 } } });
  await game.step(1);
  const cells = (await game.picture()).changedCells(picture, around(ahead, 10));
  game.expect('its blip can be seen', cells >= 2, cells);

  await placeZylon(game, { x: -4000, y: 0, z: -6000 });
  ({ objects } = await game.step(2));
  game.expect('a ship behind on the left is drawn below, to the left', objects[0].column < 76 && objects[0].row > 50, objects[0]);

  // Only the picture lies: the place opposite to the ship, seen from ours
  const opposite = around({ column: objects[0].column, row: 95 - objects[0].row }, 10);
  const honest = await game.picture();
  const echoes = [];
  await game.set({ subsystemDamage: { [SCAN]: 1 } });
  for (let i = 0; i < 20; i++) {
    await game.set({ ...hover(0), objects: { 0: { x: -4000, y: 0, z: -6000 } } }); // It would fly on
    await game.step(5);
    echoes.push((await game.picture()).changedCells(honest, opposite) >= 2);
  }
  await game.screenshot('damaged');
  const seen = echoes.filter(Boolean).length;
  if (game.graphics === 'classic') game.expect('a damaged scan shows false echoes some of the time', seen > 0 && seen < echoes.length, seen);
  else {
    // Both places at once instead of one or the other
    game.expect('a damaged scan shows false echoes all the time', seen === echoes.length, seen);
    const [now, there] = [await game.picture(), around(objects[0], 10)];
    await game.set({ objects: { 0: { z: 0 } } });
    await game.step(1);
    const gone = (await game.picture()).changedCells(now, there);
    game.expect('and the true place as well', gone >= 2, gone);
  }
  const isDrawn = (await game.picture()).drawnCells(SPACE);
  game.expect('and still shows the picture', isDrawn > 10, isDrawn);
}
