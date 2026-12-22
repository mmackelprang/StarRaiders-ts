import { isAbout, keepCalm } from '../lib/play.mjs';

export const name = 'systems';
export const stage = 1;
export const looks = 'both';

const SYSTEMS = [
  // Energy use per frame in 1/256 units: asm 7236-7243 and MSGBITTAB
  { key: 's', what: 'shields', field: 'shieldsOn', on: 'SHIELDS ON', off: 'SHIELDS OFF', drain: 8 },
  { key: 'c', what: 'attack computer', field: 'computerOn', on: 'ATTACK COMPUTER ON', off: 'ATTACK COMPUTER OFF', drain: 2 },
  { key: 't', what: 'tracking computer', field: 'trackingOn', on: 'COMPUTER TRACKING ON', off: 'TRACKING OFF', drain: 0 },
];
const FRAMES = 1024;

export async function run(game) {
  await game.start();
  await game.press('0');
  await keepCalm(game);
  await game.step(40);

  for (const { key, what, field, on, off, drain } of SYSTEMS) {
    let state = await game.press(key);
    game.expect(`${key.toUpperCase()} turns the ${what} on`, state[field] && state.message === on, state.message);
    await game.screenshot(key);
    const after = await game.step(FRAMES);
    const expected = (drain + 1) * FRAMES / 256;
    game.expect(`the ${what} uses about ${expected} energy in ${FRAMES} frames`,
      isAbout(state.energy - after.energy, expected, 1), state.energy - after.energy);
    state = await game.press(key);
    game.expect(`${key.toUpperCase()} again turns the ${what} off`, !state[field] && state.message === off, state.message);
  }
}
