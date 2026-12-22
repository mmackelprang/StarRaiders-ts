import { dock } from '../lib/pilot.mjs';
import { besiege, endFight, faceAttacker, inSights, isAbout, nearestSector, nextTurn, placeZylon, sectorAt, shootDown, takeHits, warpTo } from '../lib/play.mjs';

export const name = 'sound';
export const stage = 2;

const CENTER = 2;

const has = (frames, kind) => frames.some(f => f.some(s => s.kind === kind));
const isSilent = frames => frames.length > 0 && frames.every(f => f.length === 0);
/** Pitches of the beeper messages, as divisors of its clock (BEEPFRQTAB, asm 11380) */
const MESSAGES = {
  key: [0x10], transit: [0x18], redAlert: [0x40, 0x60], damage: [0x40, 0x20], starbase: [0x48, 0x40, 0x51],
};
const BEEPER_CLOCK = 63_921 / 2;
/** Tones that keep their pitch for 3 frames or more. Explosions have tones too, but these glide */
const steadyTones = frames => [...new Set(frames.flatMap((f, i) => f
  .filter(s => s.kind === 'tone' && [1, 2].every(n => frames[i + n]?.some(t => t.kind === 'tone' && t.hz === s.hz)))
  .map(s => s.hz)))];
/** Everything that is played, without the order */
const pitches = frames => new Set(frames.flatMap(f => f.map(s => `${s.kind} ${s.hz}`)));
const lastNoise = frames => frames.findLastIndex(f => f.some(s => s.kind === 'noise'));
const seen = frames => ({ frames: frames.length, audible: frames.filter(f => f.length).length, example: frames.find(f => f.length) });

/** Checks that sounds are asked for, not how they sound: nobody can hear anything here */
export async function run(game) {
  await game.listen();
  const contextIs = state => game.page.waitForFunction(s => window.__ear.state() === s, state, { timeout: 20_000 })
    .then(() => true, () => false);
  /** What is heard while the player does something, and shortly after */
  const during = async (action, after = 100) => {
    await game.sounds();
    await action();
    await game.step(after);
    return game.sounds();
  };
  const expectMessage = (what, frames, message) => {
    const tones = steadyTones(frames);
    const wanted = MESSAGES[message].map(divisor => BEEPER_CLOCK / (divisor + 1));
    game.expect(`${what}: its message is played`, wanted.every(hz => tones.some(t => isAbout(t, hz, hz / 100))),
      { wanted: wanted.map(Math.round), tones });
  };
  const expectNoise = (what, frames) => game.expect(`${what}: a noise is played`, has(frames, 'noise'), seen(frames));

  let state = await game.start();
  if (!await contextIs('running')) {
    game.cannotCheck('the game plays its sounds', 'the browser did not start any sound after a key press');
    return;
  }
  await game.press('0');
  await game.step(60);

  // --- Engines and silence ---
  const quiet = await during(() => game.step(20), 0);
  game.expect('a ship at rest is silent', isSilent(quiet), seen(quiet));
  const flying = await during(() => game.press('9'), 130);
  expectNoise('engines', flying);
  await game.press('p');
  const paused = await during(() => game.step(20), 0);
  game.expect('a paused game is silent', isSilent(paused), seen(paused));
  const resumed = await during(() => game.press('p'), 10);
  game.expect('the engines go on after the pause', has(resumed, 'noise'), seen(resumed));

  const setHidden = isHidden => game.page.evaluate(hidden => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, isHidden);
  await setHidden(true);
  const hidden = await contextIs('suspended');
  game.expect('a hidden window is silent', hidden, await game.page.evaluate(() => window.__ear.state()));
  await setHidden(false);
  const shown = await contextIs('running');
  game.expect('the sound returns with the window', shown, await game.page.evaluate(() => window.__ear.state()));

  await game.press('0');
  await game.step(130);

  // --- Keys and fighting ---
  for (const key of ['c', 't', 's']) expectMessage(`${key.toUpperCase()} key`, await during(() => game.press(key)), 'key');

  await game.step(260);
  const miss = await during(() => game.press('Space'), 260);
  expectNoise('torpedo', miss);
  await placeZylon(game, inSights(await game.state()), { count: 2 });
  let destroyed = null;
  const kill = await during(async () => { destroyed = await shootDown(game); }, 200);
  if (!destroyed) throw new Error('The torpedo missed');
  game.expect('destroyed Zylon: an explosion is played after the torpedo',
    lastNoise(kill) > lastNoise(miss) + 20, { torpedoEnds: lastNoise(miss), explosionEnds: lastNoise(kill) });
  await game.step(200);
  await endFight(game);
  let isHit = null;
  const shielded = await during(async () => {
    await faceAttacker(game);
    isHit = await game.until(s => s.exploding, 600);
    await endFight(game);
  }, 60);
  if (!isHit) throw new Error('The Zylon did not hit');
  expectNoise('hit on the shields', shielded);
  await game.step(250);

  // --- Travel ---
  const chart = (await game.state()).chart;
  const starbase = nearestSector({ chart, sector: isHit.sector }, c => c === 5);
  const travelled = await during(() => warpTo(game, starbase), 0);
  expectMessage('hyperspace', travelled, 'transit');
  await game.step(300);
  await game.set({ energyHi: 0x20, objects: { [CENTER]: { x: 0, y: 60, z: 900 } } });
  let docked = false;
  const transfer = await during(async () => { docked = await dock(game, 3000); }, 60);
  if (!docked) throw new Error('Could not dock');
  expectMessage('transfer complete', transfer, 'key');
  await game.step(200);
  await game.set({ objects: { [CENTER]: inSights(await game.state()) } });
  let isShot = null;
  const shot = await during(async () => { isShot = await shootDown(game); }, 200);
  if (!isShot) throw new Error('The torpedo missed the starbase');
  // It sounds like a hit on our ship, unlike a Zylon (asm 6193-6197)
  const ofHit = [...pitches(shielded)].filter(p => !pitches(kill).has(p) && !pitches(miss).has(p));
  const shared = ofHit.filter(p => pitches(shot).has(p));
  game.expect('destroyed starbase: its own explosion is played', ofHit.length > 0 && shared.length > ofHit.length / 2,
    { ofHit: ofHit.length, shared: shared.length });

  state = await game.state();
  const zylons = nearestSector(state, c => c >= 1 && c <= 4);
  await game.set({ zylonUnitTimer: 99 }); // They must not leave while we are on our way
  if ((await warpTo(game, zylons))?.sector !== zylons) throw new Error('The warp to the Zylons did not arrive');
  expectMessage('red alert', await during(() => game.step(1), 150), 'redAlert');

  // --- Messages from a starbase ---
  await game.set({ objects: { 0: { z: 0 }, 1: { z: 0 } } });
  await game.step(300);
  // Not beside our ship: no Zylon can take a side where we are
  const lost = sectorAt((zylons & 15) < 8 ? 12 : 4, 2);
  expectMessage('surrounded starbase', await during(() => besiege(game, lost), 200), 'starbase');
  await game.step(60);
  expectMessage('lost starbase', await during(() => nextTurn(game, 'STARBASE DESTROYED'), 200), 'starbase');

  // --- Damage and the end of our ship, in a new mission: novices take no damage ---
  await game.start({ level: 'commander' });
  if (!await contextIs('running')) throw new Error('No sound after loading the page again');
  await game.press('0');
  await game.press('s');
  await game.step(260);
  let damaged = null;
  const report = await during(async () => {
    damaged = (await takeHits(game, 16, s => s.damage.some(d => d > 0) || s.over)).state;
  });
  if (!damaged.damage.some(d => d > 0)) throw new Error('Sixteen hits did no damage');
  expectMessage('damage report', report, 'damage');

  await game.set({ subsystemDamage: { 2: 2 } }); // Without shields the next hit is the last
  let last = null;
  const end = await during(async () => { last = (await takeHits(game, 2, s => s.over)).state; }, 60);
  if (!last.over) throw new Error('The ship survived');
  // Random pitches for 64 frames, on top of the noise of any hit (asm 3954 and 8234-8242)
  game.expect('destroyed ship: a wilder explosion than a hit', pitches(end).size > pitches(shielded).size + 25,
    { ship: pitches(end).size, hit: pitches(shielded).size });
  await game.step(300);
  const over = await during(() => game.step(30), 0);
  game.expect('the end screen becomes silent', isSilent(over), seen(over));

  // Ending a mission at full speed must not leave the engines running
  await game.press('Space');
  await game.press('Space');
  await game.press('9');
  await game.step(130);
  await game.press('Escape');
  await game.step(70);
  await game.press('Space');
  const title = await during(() => game.step(30), 0);
  game.expect('the title screen is silent', (await game.state()).screen === 'title' && isSilent(title), seen(title));
}
