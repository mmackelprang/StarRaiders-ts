import { takeHits } from '../lib/play.mjs';

export const name = 'damage';
export const stage = 1;

const ENGINES = 1;
const SHIELDS = 2;
const DESTROYED = 2;

/** What damage does must last when the player uses the system again. Set because hits damage at random */
export async function run(game) {
  await game.start({ level: 'warrior' });
  await game.press('0');
  await game.set({ subsystemDamage: { [ENGINES]: DESTROYED } });
  await game.press('9');
  let state = await game.step(130);
  // The limit tests the bit for destroyed engines, not for damaged ones: asm 7202-7203, 6796 and 6810
  game.expect('destroyed engines go no faster than speed 5', state.speed === 16, state.speed);

  await game.press('0');
  await game.set({ subsystemDamage: { [ENGINES]: 0, [SHIELDS]: DESTROYED } });
  await game.press('s');
  state = await game.step(2);
  game.expect('destroyed shields give no protection', !state.shieldsOn, state.shieldsOn); // asm 8812-8825

  await game.press('s');
  await game.set({ subsystemDamage: { [SHIELDS]: 0 } });
  await game.press('s');
  // A warrior's hit does damage about every other time (asm 6779-6786 and 11264)
  const after = await takeHits(game, 16, s => s.damage.some(d => d > 0) || s.over);
  game.expect('hits damage the systems in a warrior mission', after.state.damage.some(d => d > 0),
    { hits: after.hits, damage: after.state.damage });
}
