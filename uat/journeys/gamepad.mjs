import { endFight, placeZylon } from '../lib/play.mjs';

export const name = 'gamepad';
export const stage = 1;
export const looks = 'both';

const DPAD = { up: 12, down: 13, left: 14, right: 15 };

export async function run(game) {
  await game.start();
  await game.press('0');

  const push = async (pad, frames) => {
    await game.gamepad(pad);
    await game.step(frames);
    await game.gamepad(null);
    return game.step(1);
  };

  for (const [what, pad] of [['stick', { axes: [1, 0] }], ['d-pad', { buttons: [DPAD.right] }]]) {
    await placeZylon(game, { x: 0, y: 0, z: 4000 });
    const { objects: [target] } = await push(pad, 10);
    game.expect(`${what} right moves a target ahead left`, target.x < 0, target.x);
  }

  await placeZylon(game, { x: 0, y: 0, z: 4000 });
  const { objects: [target] } = await push({ axes: [0.2, -0.2] }, 10);
  game.expect('a stick at rest does not steer', Math.abs(target.x) < 20 && Math.abs(target.y) < 20, target);

  const { energy: before } = await game.state();
  const { energy: after } = await push({ buttons: [0] }, 3);
  game.expect('the main button fires', before - after >= 10, before - after);

  await endFight(game);
  await game.press('g');
  // Browsers report a stick pushed up as -1
  for (const [what, pad] of [['stick', { axes: [0, -1] }], ['d-pad', { buttons: [DPAD.up] }]]) {
    const { warpMarker: from } = await game.state();
    const { warpMarker: to } = await push(pad, 20);
    game.expect(`${what} up moves the warp marker up on the chart`, to.row < from.row, [from.row, to.row]);
  }
}
