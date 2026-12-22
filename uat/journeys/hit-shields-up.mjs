import { LAYOUT } from '../driver.mjs';
import { faceAttacker, isAbout, takeHits } from '../lib/play.mjs';

export const name = 'hit-shields-up';
export const stage = 1;
export const looks = 'both';

const HITS = 16;
const CORNER = { top: LAYOUT.spaceTop, width: 20, height: 24 };
const CORNER_CELLS = Array.from({ length: CORNER.width * CORNER.height }, (_, i) =>
  ({ left: i % CORNER.width, top: CORNER.top + Math.floor(i / CORNER.width), width: 1, height: 1 }));

export async function run(game) {
  await game.start();
  await game.press('0');
  await game.press('s');
  await game.step(20); // The tint of the shields shows
  await faceAttacker(game);

  const quiet = await game.picture();
  const hit = await game.moment(s => s.exploding, 600);
  const after = ['a hit costs 100 energy', 'shields save the ship', `${HITS} hits do no damage in a novice mission`,
    'its explosion is not drawn in the corner of the screen', 'the ship can go on fighting'];
  if (!game.expect('a Zylon ahead fires and hits', hit !== null)) {
    game.cannotCheck(after, 'a Zylon ahead fires and hits');
    return;
  }
  await game.screenshot('hit');
  const atHit = (await game.picture()).drawnCells(CORNER);
  const loss = hit.before.energy - hit.after.energy;
  game.expect(after[0], isAbout(loss, 100, 1), loss);
  game.expect(after[1], !hit.after.over && hit.after.shieldsOn, { over: hit.after.over, shields: hit.after.shieldsOn });
  // The torpedo burst right at our ship. Its debris starts around the middle, or out of sight
  await game.step(24); // The flash of the hit is over (asm 8852-8856)
  const early = await game.picture();
  await game.step(16);
  const later = await game.picture();
  // Later, single pieces may fly through the corner by chance, but none may rest there
  const resting = CORNER_CELLS.filter(cell => early.changedCells(quiet, cell) && !later.changedCells(early, cell)).length;
  game.expect(after[3], atHit === quiet.drawnCells(CORNER) && resting === 0, { atHit, resting });
  const fired = await game.press('Space');
  game.expect(after[4], fired.objects[3].active && !fired.over, fired.objects[3]);

  // Damage is a matter of chance, so one hit proves little. DAMAGEPROBTAB, asm 11264
  const { hits, state } = await takeHits(game, HITS - 1);
  if (hits < HITS - 1) game.cannotCheck(after[2], `only ${hits + 1} hits`);
  else game.expect(after[2], state.damage.every(d => d === 0), state.damage);
}
