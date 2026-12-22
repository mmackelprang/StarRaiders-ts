import { cellsOf, keepCalm } from '../lib/play.mjs';

export const name = 'real-time';
export const stage = 1;

/** The only journey on the game's own clock: everything else steps frames by hand */
export async function run(game) {
  await game.start();
  await game.press('0');
  await keepCalm(game);
  await game.step(40);
  const run = await game.page.evaluate(async () => {
    const uat = window.__uat;
    const start = { time: performance.now(), frames: uat.frames(), tick: uat.snapshot().tick };
    let displayed = 0;
    uat.freeze(false);
    while (performance.now() - start.time < 2000) {
      await new Promise(requestAnimationFrame);
      displayed++;
    }
    const seconds = (performance.now() - start.time) / 1000;
    return { seconds, displayed, frames: uat.frames() - start.frames, steps: (uat.snapshot().tick - start.tick + 256) % 256 };
  });
  const label = 'the game runs at 60 frames a second';
  const pace = 'at rest, a game step takes a little more than a frame';
  const possible = Math.min(run.displayed, run.seconds * 60);
  if (possible < 60) game.cannotCheck([label, pace], `this machine only displayed ${run.displayed} frames in 2 seconds`);
  else {
    game.expect(label, run.frames > possible * 0.8 && run.frames <= run.seconds * 60 + 4, run);
    game.expect(pace, run.steps > run.frames * 0.8 && run.steps <= run.frames + 1, run);
  }

  const before = await game.state();
  // The page itself stops the clock at the first torpedo: on a slow computer we would be too late.
  // Without one, it stops long after the tap
  const frozen = game.page.evaluate(async () => {
    const uat = window.__uat;
    const start = performance.now();
    while (performance.now() - start < 5000 && !uat.snapshot().objects.slice(3).some(t => t.active)) {
      await new Promise(requestAnimationFrame);
    }
    uat.freeze(true);
  });
  await game.page.keyboard.press('Space', { delay: 80 });
  await frozen;
  const after = await game.step(8); // It starts below the picture
  const torpedo = after.objects.slice(3).find(t => t.active);
  game.expect('a normal tap on Space fires', torpedo && before.energy - after.energy >= 10, after.objects.slice(3));
  await game.screenshot('torpedo');
  const cells = torpedo ? await cellsOf(game, after.objects.indexOf(torpedo)) : 0;
  game.expect('its torpedo can be seen', cells >= 4, cells);
}
