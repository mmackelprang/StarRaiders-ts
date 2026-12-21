import { problems, randomSource } from '../lib/random-play.mjs';

export const name = 'random-keys';
export const stage = 1;
export const slow = 1;

const TEN_MINUTES = 10 * 60 * 60;
const KEYS = [
  // Listed more often = pressed more often
  ...Array(12).fill('Space'),
  ...['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].flatMap(k => Array(6).fill(k)),
  ...'ffffaallggggshhcctmpp0123456789vx'.split(''),
  'Enter',
];

export async function run(game) {
  await game.start({ level: 'warrior' });
  const random = randomSource(game.seed);
  const log = [];
  const bad = new Map();
  const down = new Set();
  let frames = 0;
  let missions = 1;
  let reloads = 0;
  let previous = await game.state();
  let overSince = null;

  while (frames < TEN_MINUTES) {
    const key = random(600) === 0 ? 'Escape' : KEYS[random(KEYS.length)];
    const isDown = down.has(key);
    await game.page.keyboard[isDown ? 'up' : 'down'](key);
    down[isDown ? 'delete' : 'add'](key);
    // Rarely more than two keys at once, as with real hands
    if (down.size > 2) {
      const [oldest] = down;
      await game.page.keyboard.up(oldest);
      down.delete(oldest);
      log.push(`${frames} up ${oldest}`);
    }
    log.push(`${frames} ${isDown ? 'up' : 'down'} ${key}`);
    const count = 1 + random(24);
    const state = await game.step(count);
    frames += count;

    for (const problem of problems(state, previous)) {
      if (!bad.has(problem)) bad.set(problem, { frame: frames, lastKeys: log.slice(-6) });
    }
    if (previous.screen === 'title' && state.screen === 'playing') missions++;
    previous = state;

    // Space is pressed all the time, so an end screen that lasts has no way out. The last check
    // reports that; here, reload and spend the rest of the time playing
    overSince = state.over ? overSince ?? frames : null;
    if (overSince !== null && frames - overSince > 1200 && frames < TEN_MINUTES - 1200) {
      for (const held of down) await game.page.keyboard.up(held);
      down.clear();
      missions++;
      reloads++;
      previous = await game.start({ level: 'warrior', seed: game.seed + missions });
      log.push(`${frames} reload with seed ${game.seed + missions}`);
    }
  }
  for (const key of down) await game.page.keyboard.up(key);
  await game.screenshot('end');

  game.expect('ten minutes of random keys never break a rule of the game', bad.size === 0,
    { seed: game.seed, problems: Object.fromEntries([...bad].slice(0, 5)) });

  // Whatever state that left behind, a player must be able to go on
  let state = await game.step(1);
  if (state.paused) state = await game.press('p');
  if (state.over) {
    await game.step(90);
    state = await game.press('Space');
  }
  if (state.screen === 'title') state = await game.press('Space');
  game.expect('after every mission a new one can be played', state.screen === 'playing' && !state.over && reloads === 0, { screen: state.screen, over: state.over, missions, reloads });
  const { tick } = await game.state();
  const views = [];
  for (const key of 'algf') views.push((await game.press(key)).view);
  game.expect('afterwards the game still runs and obeys', views.join() === 'aft,scan,chart,front' &&
    (await game.state()).tick !== tick, views);
}
