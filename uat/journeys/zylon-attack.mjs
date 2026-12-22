import { around } from '../driver.mjs';
import { endFight, inSights, keepCalm, placeZylon, shootDown } from '../lib/play.mjs';

export const name = 'zylon-attack';
export const stage = 1;
export const looks = 'both';

const isShip = o => o.active && o.kind.startsWith('zylon');
const isShot = o => o.active && o.kind === 'torpedo';
const ships = state => state.objects.slice(0, 2).filter(isShip);

/** Watch the sector for some time. Calls `see` with every state */
async function watch(game, frames, see) {
  for (let i = 0; i < frames; i++) see(await game.step(1));
}

/** Zylon ships come, attack and shoot by themselves (MANEUVER, asm 5524-5849) */
export async function run(game) {
  await game.start({ level: 'pilot' });
  await game.press('0');
  await game.press('s');
  const { sector } = await game.state();

  // --- Ahead ---
  await game.set({ galaxyMap: { [sector]: 2 }, vicinityMask: 0x0F });
  const arrival = await game.until(s => ships(s).length === 2, 30);
  game.expect('two ships of the sector arrive, far ahead', arrival !== null && ships(arrival).every(o => o.z > 0x6000),
    arrival?.objects.slice(0, 2));
  // Some ships wander about first. About one pair in 14 does so for minutes, in the original too, so take two that
  // attack at once (flight pattern 0, asm 5667-5676)
  await game.set({ flightPattern: { 0: 0, 1: 0 } });
  const near = await game.until(s => ships(s).some(o => Math.abs(o.z) < 0x2000), 1500, 4);
  game.expect('they come close without being chased', near !== null, near?.objects.slice(0, 2));
  await game.screenshot('close');

  // A torpedo that we do not stop flies for 62 frames, and the next one follows within a few turns
  await endFight(game);
  let shots = 0;
  let last = 0;
  for (let i = 0; i < 20; i++) {
    if (i % 5 === 0) {
      await placeZylon(game, { x: 1500, y: 0, z: 6000 });
      if (i === 0) await game.set({ zylonTorpedoLife: 0, objects: { 2: { z: 0 } } });
      else await game.set({ zylonTorpedoLife: last ? 1 : 0, objects: { 2: { z: 0 } } });
    }
    await watch(game, 20, ({ objects: [, , shot] }) => {
      const z = isShot(shot) ? shot.z : 0;
      if (z > last) shots++;
      last = z;
    });
  }
  game.expect('a ship in range shoots again and again', shots >= 4, shots);
  game.expect('our ship lasts behind its shields', !(await game.state()).over);

  // --- From behind ---
  await endFight(game);
  await game.step(130); // Explosions are over
  await game.press('a'); // Seen, its torpedo keeps its place: a meteor cannot take it
  await placeZylon(game, { x: 0, y: 0, z: -4000 });
  await game.set({ zylonTorpedoLife: 0, torpedoDelay: 0, objects: { 2: { z: 0 } } });
  const fired = await game.until(s => isShot(s.objects[2]), 30);
  const coming = await game.step(10);
  game.expect('a ship behind us shoots too, and its torpedo comes closer',
    fired !== null && fired.objects[2].z < 0 && coming.objects[2].z >= fired.objects[2].z + 700, [fired?.objects[2], coming.objects[2]]);
  const hit = await game.moment(s => s.exploding, 100);
  game.expect('it hits our ship', hit !== null && hit.before.energy - hit.after.energy >= 100, [hit?.before.energy, hit?.after.energy]);
  await endFight(game);
  await game.step(130);

  await keepCalm(game, { kind: 'torpedo', z: -7900 });
  await game.step(1);
  const empty = await game.picture();
  await placeZylon(game, { ...inSights(await game.state()), z: -2500 });
  await keepCalm(game, { kind: 'torpedo', z: -7900 });
  const behind = await game.step(1);
  await game.screenshot('behind');
  const cells = behind.objects[0].column < 0 ? 0 : (await game.picture()).changedCells(empty, around(behind.objects[0]));
  game.expect('a ship behind us can be seen in the aft view', cells >= 6, { cells, ship: behind.objects[0] });
  const kill = await shootDown(game);
  game.expect('and shot down', kill?.kills === behind.kills + 1, kill?.kills);
}
