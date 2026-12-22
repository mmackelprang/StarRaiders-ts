import { inSights, placeZylon, shootDown } from '../lib/play.mjs';

export const name = 'clear-sector';
export const stage = 1;

const isShip = o => o.active && o.kind.startsWith('zylon');

/** Four ships in a sector, two of them present at a time (MANEUVER, asm 5525 on) */
export async function run(game) {
  await game.start();
  await game.press('0');
  await placeZylon(game, { x: 3000, y: 0, z: 8000 }, { count: 4, slot: 1 });
  await placeZylon(game, { x: -3000, y: 0, z: 8000 }, { count: 4, slot: 0 });

  for (let kill = 1; kill <= 4; kill++) {
    const labels = [`ship ${kill} of 4 is there to fight`, `ship ${kill} of 4 leaves ${4 - kill} on the chart`];
    const found = await game.until(s => s.objects.slice(0, 2).some(isShip), 300);
    if (!game.expect(labels[0], found !== null)) {
      for (let k = kill; k <= 4; k++) {
        if (k > kill) game.cannotCheck(`ship ${k} of 4 is there to fight`, labels[0]);
        game.cannotCheck(`ship ${k} of 4 leaves ${4 - k} on the chart`, labels[0]);
      }
      return;
    }
    await game.step(260); // Both barrels are ready again and the explosion is over
    const state = await game.state();
    const slot = state.objects.findIndex(isShip);
    // A fighter: a basestar only falls to a torpedo younger than 15 frames (asm 7009)
    await game.set({
      count256: 1,
      objects: { [slot]: { kind: 'zylon fighter', ...inSights(state), vx: 0, vy: 0, vz: 0 } },
    });
    const hit = await shootDown(game);
    if (!hit) throw new Error(`The torpedo missed ship ${kill}`);
    game.expect(labels[1], hit.chart[hit.sector] === 4 - kill, hit.chart[hit.sector]);
  }
}
