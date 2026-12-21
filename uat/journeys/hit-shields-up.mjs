import { faceAttacker, isAbout } from '../lib/play.mjs';

export const name = 'hit-shields-up';
export const stage = 1;

export async function run(game) {
  await game.start();
  await game.press('0');
  await game.press('s');
  await faceAttacker(game);

  const quiet = await game.picture();
  let last = await game.state();
  let hit = null;
  for (let f = 0; f < 600 && !hit; f++) {
    const now = await game.step(1);
    if (now.exploding) hit = { before: last, after: now };
    last = now;
  }
  const after = ['a hit costs 100 energy', 'shields save the ship', 'novice missions take no damage',
    'its explosion is not drawn in the corner of the screen', 'the ship can go on fighting'];
  if (!game.expect('a Zylon ahead fires and hits', hit !== null)) {
    game.cannotCheck(after, 'a Zylon ahead fires and hits');
    return;
  }
  await game.screenshot('hit');
  const loss = hit.before.energy - hit.after.energy;
  game.expect(after[0], isAbout(loss, 100, 1), loss);
  game.expect(after[1], !hit.after.over && hit.after.shieldsOn, { over: hit.after.over, shields: hit.after.shieldsOn });
  game.expect(after[2], hit.after.damage.every(d => d === 0), hit.after.damage); // DAMAGEPROBTAB, asm 11264
  // The torpedo burst right at our ship. Its debris belongs around the middle, or out of sight
  const corner = (await game.picture()).changedCells(quiet, { top: 16, width: 20, height: 12 });
  game.expect(after[3], corner === 0, `${corner} cells`);
  const fired = await game.press('Space');
  game.expect(after[4], fired.objects[3].active && !fired.over, fired.objects[3]);
}
