export const name = 'damage';
export const stage = 1;

const ENGINES = 1;
const SHIELDS = 2;

/** Damage must keep its effect when the player uses the system again. Set because hits damage at random */
export async function run(game) {
  await game.start();
  await game.press('0');
  await game.set({ subsystemDamage: { [ENGINES]: 1 } });
  await game.press('9');
  let state = await game.step(130);
  game.expect('damaged engines go no faster than speed 5', state.speed <= 16, state.speed); // asm 7202-7206

  await game.press('0');
  await game.set({ subsystemDamage: { [ENGINES]: 0, [SHIELDS]: 2 } });
  state = await game.press('s');
  state = await game.step(2);
  game.expect('destroyed shields give no protection', !state.shieldsOn, state.shieldsOn); // asm 8812-8825
}
