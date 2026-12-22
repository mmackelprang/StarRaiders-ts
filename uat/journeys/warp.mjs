import { around, SPACE_VIEW } from '../driver.mjs';
import { isAbout, nearestSector, selectSector } from '../lib/play.mjs';

export const name = 'warp';
export const stage = 1;
export const looks = 'both';

/** One trip with the player's keys, checking each phase on the way */
async function trip(game, where, sector, from) {
  const chosen = await selectSector(game, sector);
  await game.screenshot(`chart-${where}`);
  game.expect(`${where}: a warp costs energy`, chosen.warpEnergy >= 100, chosen.warpEnergy);
  if (from === 'front') await game.press('f');
  const before = await game.picture();

  const engaged = await game.press('h');
  game.expect(`${where}: H engages the warp`, engaged.warp === 'engaged' && engaged.message === 'HYPERWARP ENGAGED',
    [engaged.warp, engaged.message]);
  game.expect(`${where}: the warp is seen in the front view`, engaged.view === 'front', engaged.view);
  const marker = engaged.objects[3];
  const cells = marker.column < 0 ? 0 : (await game.picture()).changedCells(before, around(marker));
  game.expect(`${where}: the target marker can be seen`, marker.kind === 'warp marker' && cells >= 4, { marker, cells });

  await game.until(s => s.speed >= 200, 300);
  await game.screenshot(`trails-${where}`);

  const rest = ['hyperspace is announced', 'the ship arrives', 'it is the chosen sector', 'the trip costs what the chart said', 'the ship slows to a stop'];
  const labels = rest.map(l => `${where}: ${l}`);
  const inside = await game.until(s => s.warp === 'hyperspace', 300);
  if (!game.expect(`${where}: the ship enters hyperspace`, inside !== null)) {
    game.cannotCheck(labels, `${where}: the ship enters hyperspace`);
    return null;
  }
  const { message } = await game.step(1);
  game.expect(labels[0], message === 'HYPERSPACE', message);

  const arrived = await game.until(s => s.warp === 'off', 600);
  if (!game.expect(labels[1], arrived !== null)) {
    game.cannotCheck(labels.slice(2), labels[1]);
    return null;
  }
  game.expect(labels[2], arrived.sector === sector, { chosen: sector, arrived: arrived.sector });
  const cost = inside.energy - arrived.energy;
  // The original charges one chunk of 10 less (asm 4818), and the ship's systems use a little
  game.expect(labels[3], isAbout(cost, inside.warpEnergy, 14) && isAbout(chosen.warpEnergy, inside.warpEnergy, 30),
    { chart: chosen.warpEnergy, onEntry: inside.warpEnergy, paid: cost });
  const announced = await game.step(1);
  // The signal changes every 32 frames (asm 3773-3789). Modern graphics fade to it over 10
  await game.step(12);
  announced.backgrounds = [];
  for (let i = 0; i < 3; i++) {
    announced.backgrounds.push((await game.picture()).background(SPACE_VIEW));
    await game.step(32);
  }
  const { speed } = await game.step(260);
  game.expect(labels[4], speed === 0, speed);
  return announced;
}

export async function run(game) {
  let state = await game.start();
  const quiet = await trip(game, 'empty sector', nearestSector(state, c => c === 0), 'front');
  const label = 'empty sector: arrival is announced';
  if (quiet) game.expect(label, quiet.message === 'HYPERWARP COMPLETE', quiet.message);
  else game.cannotCheck(label, 'empty sector: the ship arrives');

  state = await game.state();
  const battle = await trip(game, 'Zylon sector', nearestSector(state, c => c >= 2 && c <= 4), 'chart');
  const labels = ['Zylon sector: red alert is announced', 'Zylon sector: two Zylons are ahead', 'Zylon sector: red alert flashes'];
  if (!battle) {
    game.cannotCheck(labels, 'Zylon sector: the ship arrives');
    return;
  }
  game.expect(labels[0], battle.message?.trim() === 'RED ALERT', battle.message); // asm 4884
  game.expect(labels[2], new Set(battle.backgrounds).size === 2 && new Set(quiet?.backgrounds).size === 1,
    { alert: battle.backgrounds, quiet: quiet?.backgrounds });
  const ships = (await game.state()).objects.slice(0, 2);
  await game.screenshot('zylons');
  game.expect(labels[1], ships.every(s => s.active && s.kind.startsWith('zylon') && s.z > 0 && s.z < 0x4000), ships);
}
