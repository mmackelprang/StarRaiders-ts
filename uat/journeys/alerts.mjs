import { SPACE_VIEW } from '../driver.mjs';
import { faceAttacker, sectorAt, takeHits } from '../lib/play.mjs';

export const name = 'alerts';
export const stage = 2;

/** In the order of subsystemDamage (DAMAGEPHRTAB, asm 11270) */
const SYSTEMS = ['PHOTONS', 'ENGINES', 'SHIELDS', 'COMPUTER', 'SECTOR SCAN', 'SUB-SPACE RADIO'];
const LOST = sectorAt(4, 2);

/** RED ALERT is part of the warp journey */
export async function run(game) {
  const start = await game.start({ level: 'warrior' });
  await game.press('0');
  let state = await game.press('x');
  game.expect('a key without a meaning shows WHATS WRONG?', state.message === 'WHATS WRONG?', state.message);

  // --- Shields and hits, asm 3773-3789 and 4051-4063 ---
  await game.step(100);
  const background = async () => (await game.picture()).background(SPACE_VIEW);
  const plain = await background();
  await game.press('s');
  await game.step(20);
  const tinted = await background();
  await game.screenshot('shields');
  await game.press('s');
  await game.step(20);
  const again = await background();
  game.expect('shields tint space while they are on', tinted !== plain && again === plain, { plain, tinted, again });

  await game.press('s');
  await game.step(20);
  await faceAttacker(game);
  const hit = await game.until(s => s.exploding, 600);
  if (!hit) throw new Error('The Zylon did not hit');
  await game.step(2);
  const flash = await background();
  await game.screenshot('hit');
  await game.set({ subsystemDamage: Object.fromEntries(SYSTEMS.map((_, i) => [i, 0])) });
  await game.step(40);
  const calm = await background();
  game.expect('a hit flashes the screen', ![plain, tinted].includes(flash), { plain, tinted, flash });
  game.expect('the flash is over soon', calm === tinted, { tinted, calm });

  // --- Damage report, asm 6796-6829 ---
  const report = ['damage is reported with DAMAGE CONTROL', 'the report names the system and how bad it is'];
  ({ state } = await takeHits(game, 16, s => s.damage.some(d => d > 0) || s.over));
  if (state.over || !state.damage.some(d => d > 0)) {
    game.cannotCheck(report, 'sixteen hits did no damage');
  } else {
    // The attacker must not add more
    await game.set({ galaxyMap: { [state.sector]: 0 }, objects: { 0: { z: 0 }, 1: { z: 0 } } });
    const messages = new Set();
    for (let i = 0; i < 60; i++) messages.add((await game.step(5)).message);
    const system = state.damage.findIndex(d => d > 0);
    const [damageWord] = state.damage[system] === 2 ? ['DESTROYED'] : ['DAMAGED'];
    game.expect(report[0], messages.has('DAMAGE CONTROL'), [...messages]);
    const text = [...messages].join(' ');
    game.expect(report[1], text.includes(SYSTEMS[system]) && text.includes(damageWord), { system: SYSTEMS[system], damageWord, messages: [...messages] });
  }

  // --- A starbase under siege, asm 8901-8936 and 8991-9008 ---
  // Three sides are taken. The last group is processed first and takes the fourth
  await game.set({
    subsystemDamage: { 5: 0 }, huntTimer: 0,
    galaxyMap: Object.fromEntries(start.chart.map((_, i) => [i, {
      [LOST]: 5, [LOST - 1]: 2, [LOST + 1]: 2, [LOST + 16]: 2, [LOST - 32]: 1,
    }[i] ?? 0])),
  });
  /** Skip the waiting for the Zylons' next turn, not the turn. 41 frames is one clock tick */
  const nextTurn = async message => {
    await game.set({ zylonUnitTimer: 0 });
    return game.until(s => s.message === message, 45);
  };
  const surrounded = await nextTurn('STARBASE SURROUNDED');
  const lost = 'a surrounded starbase is reported as destroyed one turn later';
  if (!game.expect('STARBASE SURROUNDED is announced', surrounded?.chart[LOST] === 5, surrounded?.message)) {
    game.cannotCheck(lost, 'STARBASE SURROUNDED is announced');
    return;
  }
  await game.step(300); // The message stays for 254 frames
  const destroyed = await nextTurn('STARBASE DESTROYED');
  game.expect(lost, destroyed !== null && destroyed.chart[LOST] !== 5 && destroyed.starbases === 0,
    { message: destroyed?.message, sector: destroyed?.chart[LOST] });
}
