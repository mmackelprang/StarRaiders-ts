import { dock, fight, warp } from '../lib/pilot.mjs';
import { nearestSector } from '../lib/play.mjs';
import { createLogbook, LONGEST_WARP, randomSource } from '../lib/random-play.mjs';

export const name = 'random-keys';
export const stage = 1;
export const slow = 1;

const EIGHT_MINUTES = 8 * 60 * 60;
const KEYS = [
  // Listed more often = pressed more often
  ...Array(12).fill('Space'),
  ...['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].flatMap(k => Array(6).fill(k)),
  ...'ffffaallggggshhcctmpp0123456789vx'.split(''),
  'Enter',
];
/** Keys that must not disturb a warp. Speed keys abort it, and Escape and P end or stop it */
const HARMLESS = ['Space', 's', 'c', 't', 'm', 'h', 'x'];
const OTHER_VIEWS = ['a', 'l', 'g'];
/** Well below what any seed reached: less means that something keeps the game from being played */
const AT_LEAST = { warps: 8, blindWarps: 2, kills: 4, dockings: 1, missions: 2 };

/** A player who sometimes hits any key, and in between travels, fights and docks on purpose */
export async function run(game) {
  const random = randomSource(game.seed);
  const down = new Set();
  const log = [];
  let state = await game.start({ level: 'warrior' });
  const book = createLogbook(state);
  game.onStep = (s, frames) => book.see(s, frames, log.slice(-6));
  const stuck = [];

  /** Press and release anything for a while */
  async function mash(frames) {
    const end = game.frames + frames;
    let pausedSince = null;
    while (game.frames < end) {
      const key = pausedSince !== null && game.frames - pausedSince > 60 ? 'p'
        : random(600) === 0 ? 'Escape' : KEYS[random(KEYS.length)];
      const isDown = down.has(key);
      await game.page.keyboard[isDown ? 'up' : 'down'](key);
      down[isDown ? 'delete' : 'add'](key);
      log.push(`${game.frames} ${isDown ? 'up' : 'down'} ${key}`);
      // Rarely more than two keys at once, as with real hands
      if (down.size > 2) {
        const [oldest] = down;
        await game.page.keyboard.up(oldest);
        down.delete(oldest);
        log.push(`${game.frames} up ${oldest}`);
      }
      state = await game.step(1 + random(24));
      pausedSince = state.paused ? pausedSince ?? game.frames : null;
    }
    for (const key of down) await game.page.keyboard.up(key);
    down.clear();
  }

  /** Whatever that left behind, a player must be able to go on, in a new mission if this one is over */
  async function beReady() {
    state = await game.step(1);
    if (state.paused) state = await game.press('p');
    if (state.over) {
      await game.step(90);
      state = await game.press('Space');
    }
    if (state.screen === 'title') state = await game.press('Space');
    const isReady = state.screen === 'playing' && !state.over && !state.paused;
    if (!isReady) stuck.push({ frame: game.frames, screen: state.screen, over: state.over, paused: state.paused });
    return isReady;
  }

  for (let trip = 0; game.frames < EIGHT_MINUTES; trip++) {
    await mash(200 + random(500));
    if (trip === 5) await game.press('Escape'); // By chance alone, some sessions are one long mission
    if (!await beReady()) break;
    if (state.warp !== 'off') await game.press('0');

    const wantsStarbase = trip % 3 === 0 || state.energy < 4000 || state.damage.includes(2);
    const starbase = nearestSector(state, c => c === 5);
    const sector = wantsStarbase && starbase !== undefined ? starbase : nearestSector(state, c => c >= 1 && c <= 4);
    log.push(`${game.frames} warp to ${sector}`);
    // Every other trip looks elsewhere from some moment on until the arrival
    let lookAway = trip % 2 === 1 ? null : Infinity;
    let isAway = false;
    await warp(game, sector, {
      maxFrames: LONGEST_WARP + 100,
      fidget: async () => {
        lookAway ??= game.frames + random(250);
        if (!isAway && game.frames >= lookAway) {
          isAway = true;
          return game.press(OTHER_VIEWS[(trip >> 1) % 3]);
        }
        if (random(8) > 0) return null;
        if (isAway || random(2) === 0) return game.press(HARMLESS[random(HARMLESS.length)]);
        await game.press(OTHER_VIEWS[random(3)]);
        return game.press('f');
      },
    });
    await mash(random(150));
    if (!await beReady()) break;
    if (state.inStarbaseSector) await dock(game, 4000);
    else await fight(game, 1200);
  }
  await game.screenshot('end');

  const { played, problems } = book;
  game.expect('eight minutes of play never break a rule of the game', problems.size === 0,
    { seed: game.seed, problems: Object.fromEntries([...problems].slice(0, 5)) });
  game.expect('after every mission a new one can be played', stuck.length === 0, stuck);
  game.expect('the ship really travelled, fought and docked, in more than one mission',
    Object.entries(AT_LEAST).every(([what, count]) => played[what] >= count) &&
    Object.keys(played.views).length === 4 && played.paused < played.frames / 5, played);

  await beReady();
  const { tick } = await game.state();
  const views = [];
  for (const key of 'algf') views.push((await game.press(key)).view);
  game.expect('afterwards the game still runs and obeys', views.join() === 'aft,scan,chart,front' &&
    (await game.state()).tick !== tick, views);
}
