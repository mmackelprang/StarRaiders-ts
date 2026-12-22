import { around } from '../driver.mjs';
import { placeZylon } from '../lib/play.mjs';

export const name = 'steering';
export const stage = 1;
export const looks = 'both';

// Up dips the nose, as in the original: what is ahead moves up on the screen
const TURNS = [
  ['ArrowRight', 'left', o => o.x < 0 && o.column < 80],
  ['ArrowLeft', 'right', o => o.x > 0 && o.column > 80],
  ['ArrowUp', 'up', o => o.y > 0 && o.row < 48],
  ['ArrowDown', 'down', o => o.y < 0 && o.row > 48],
];
const MARKER = [
  ['ArrowRight', 'right', (a, b) => b.column > a.column && b.row === a.row],
  ['ArrowLeft', 'left', (a, b) => b.column < a.column && b.row === a.row],
  ['ArrowUp', 'up', (a, b) => b.row < a.row && b.column === a.column],
  ['ArrowDown', 'down', (a, b) => b.row > a.row && b.column === a.column],
];

export async function run(game) {
  await game.start();
  await game.press('0');

  for (const [key, direction, isRight] of TURNS) {
    await placeZylon(game, { x: 0, y: 0, z: 4000 });
    const { objects: [target] } = await game.hold(key, 10);
    const cells = (await game.picture()).drawnCells(around(target));
    game.expect(`${key} moves a target ahead ${direction}`, isRight(target) && cells >= 2, { target, cells });
  }

  await placeZylon(game, { x: 0, y: 0, z: 4000 });
  await game.hold('ArrowRight', 10);
  const turned = await game.state();
  const later = await game.step(10);
  game.expect('the ship stops turning when the key is released',
    Math.abs(later.objects[0].x - turned.objects[0].x) < 20, [turned.objects[0].x, later.objects[0].x]);

  await game.press('g');
  for (const [key, direction, isRight] of MARKER) {
    const { warpMarker: before } = await game.state();
    const { warpMarker: after } = await game.hold(key, 20);
    game.expect(`${key} moves the warp marker ${direction} on the chart`, isRight(before, after), { before, after });
  }
}
