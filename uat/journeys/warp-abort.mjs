import { isAbout, selectSector } from '../lib/play.mjs';

export const name = 'warp-abort';
export const stage = 1;

/** The parts of a warp, and how to recognise them */
const PHASES = [
  ['while accelerating', s => s.warp === 'engaged' && s.speed >= 60],
  ['among the star trails', s => s.warp === 'engaged' && s.speed >= 160],
  ['in hyperspace', s => s.warp === 'hyperspace'],
];

export async function run(game) {
  const start = await game.start();
  // Far enough for some time in hyperspace. The chart is empty there or not: nobody arrives
  await selectSector(game, start.sector > 63 ? 2 : 126);
  await game.press('f');

  for (const [when, isThere] of PHASES) {
    const [ignored, aborts, cost, stays] = [
      `${when}, Space does nothing`, `${when}, a speed key aborts the warp`,
      `${when}, aborting costs 100 energy`, `${when}, an aborted warp ends where it began`,
    ];
    await game.press('h');
    const before = await game.until(isThere, 400);
    if (!before) throw new Error(`The warp never got as far as '${when}'`);

    // The trigger is ignored during a warp (asm 6503)
    const spaced = await game.press('Space');
    const drain = when === 'in hyperspace' ? 20 : 0; // 10 energy a frame, whatever is pressed
    game.expect(ignored, spaced.warp === before.warp && !spaced.objects.slice(3).some(o => o.kind === 'torpedo' && o.active) &&
      isAbout(before.energy - spaced.energy, drain, 1) && spaced.message !== 'HYPERWARP ABORTED',
    { warp: spaced.warp, cost: before.energy - spaced.energy, objects: spaced.objects.slice(3), message: spaced.message });

    // KEYBOARD and ABORTWARP, asm 7198-7200 and 4906-4909
    const aborted = await game.press('9');
    game.expect(aborts, aborted.warp === 'off' && aborted.message === 'HYPERWARP ABORTED', [aborted.warp, aborted.message]);
    game.expect(cost, isAbout(spaced.energy - aborted.energy, 100, 1), spaced.energy - aborted.energy);
    const later = await game.step(300);
    game.expect(stays, later.warp === 'off' && later.speed === 0 && later.sector === start.sector,
      { warp: later.warp, speed: later.speed, sector: later.sector });
  }
}
