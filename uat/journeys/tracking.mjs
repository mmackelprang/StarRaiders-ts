import { around } from '../driver.mjs';
import { endFight, hover, keepCalm, placeZylon } from '../lib/play.mjs';

export const name = 'tracking';
export const stage = 2;
export const looks = 'both';

const isShot = o => o.active && o.kind === 'torpedo';

/** With T on, the view follows a ship that flies past us and attacks from behind (asm 3887-3900) */
export async function run(game) {
  await game.start({ level: 'pilot' });
  await game.press('0');
  await game.press('s');
  await game.press('c');
  const on = await game.press('t');
  game.expect('T turns the tracking computer on', on.trackingOn && on.message === 'COMPUTER TRACKING ON', on.message);
  await game.step(70); // The message is over

  // --- A ship comes, passes us and shoots from behind. It flies by itself ---
  const approach = async () => {
    await placeZylon(game, { x: 500, y: 200, z: 2500 });
    // Attacks from behind, for the next 100 of its turns
    await game.set({ isBackAttack: { 0: 1 }, milestoneTimer: { 0: 100 }, velocityIndex: { 0: 12, 2: 7, 4: 7 } });
  };
  await approach();
  const passing = await game.moment(s => s.objects[0].z < 0, 600);
  game.expect('the front view stays open until the ship has passed', passing?.before.view === 'front' && passing.before.objects[0].z >= 0,
    passing && [passing.before.view, passing.before.objects[0]]);
  await game.screenshot('before');
  const turned = await game.until(s => s.view === 'aft', 3);
  game.expect('then the aft view opens by itself', turned !== null);
  await game.screenshot('after');
  const named = await game.step(1);
  game.expect('and is named', named.message === 'AFT VIEW', named.message);

  await game.set({ zylonTorpedoLife: 0, torpedoDelay: 0, objects: { 2: { z: 0 } } });
  const fired = await game.until(s => isShot(s.objects[2]) && s.objects[2].column >= 0, 200);
  game.expect('the ship shoots from behind, in full view', fired !== null && fired.view === 'aft' && fired.objects[2].z < 0, fired?.objects[2]);
  await game.screenshot('attack');
  await placeZylon(game, { x: 0, y: 0, z: -4000 }); // This one cannot miss
  await game.set({ zylonTorpedoLife: 0, torpedoDelay: 0, objects: { 2: { z: 0 } } });
  const hit = await game.until(s => s.exploding, 200);
  game.expect('and hits us', hit !== null && hit.view === 'aft', hit?.view);
  await endFight(game);
  const calm = await game.step(130);
  game.expect('without a target the view stays', calm.view === 'aft', calm.view);

  // --- By hand ---
  await game.set({ subsystemDamage: { 3: 0 }, drainAttComp: 2 }); // The hit may have destroyed the computer
  await placeZylon(game, { x: 300, y: 300, z: -3000 });
  await keepCalm(game, { kind: 'torpedo', z: -7900 });
  const front = await game.hold('f', 1);
  const back = await game.step(1);
  game.expect('F opens the front view for a single frame, as in the original', front.view === 'front' && back.view === 'aft', [front.view, back.view]);
  game.expect('then the target is in view again', back.objects[0].column >= 0, back.objects[0]);
  const ship = await game.picture();
  await game.set({ objects: { 0: { z: 0 } } });
  await game.step(1);
  const cells = (await game.picture()).changedCells(ship, around(back.objects[0]));
  game.expect('the ship is drawn there', cells >= 6, cells);

  await placeZylon(game, { x: 300, y: 300, z: -3000 });
  for (const [key, view] of [['l', 'scan'], ['g', 'chart']]) {
    const opened = await game.press(key);
    const later = await game.step(20);
    game.expect(`the ${view} stays open`, opened.view !== 'aft' && later.view === opened.view, [opened.view, later.view]);
  }

  // --- Back to the front, and off ---
  await game.press('a');
  await placeZylon(game, { x: 300, y: 300, z: 3000 });
  await game.set(hover(0));
  const ahead = await game.step(2);
  game.expect('a target ahead opens the front view', ahead.view === 'front', ahead.view);
  await game.press('t');
  await placeZylon(game, { x: 300, y: 300, z: -3000 });
  const off = await game.step(20);
  game.expect('with T off nothing switches', !off.trackingOn && off.view === 'front', off.view);
  await endFight(game);
}
