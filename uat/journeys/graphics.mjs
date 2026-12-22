import { around, SPACE_VIEW } from '../driver.mjs';

export const name = 'graphics';
export const stage = 3;

/** Switching between classic and modern graphics. Other journeys play in both */
export async function run(game) {
  await game.open();
  const title = await game.press('v');
  game.expect('V switches to modern graphics on the title screen', title.graphics === 'modern', title.graphics);
  await game.page.reload();
  await game.page.waitForFunction(() => window.__uat);
  const reloaded = await game.state();
  game.expect('the choice is remembered when the page is loaded again', reloaded.graphics === 'modern', reloaded.graphics);

  await game.start(); // Classic again, by pressing V
  await game.press('0');
  await game.step(20);
  const empty = {};
  for (const look of ['modern', 'classic']) {
    await game.press('v');
    empty[look] = await game.picture();
  }
  await game.set({ objects: { 0: { kind: 'zylon fighter', x: 0, y: 40, z: 400, vx: 0, vy: 0, vz: 0 } } });
  await game.step(2);
  const before = await game.press('p');
  const ship = around(before.objects[0], 24);
  const classic = await game.picture();
  await game.screenshot('classic');
  await game.press('v');
  const modern = await game.picture();
  await game.screenshot('modern');
  const drawn = { classic: classic.changedCells(empty.classic, ship), modern: modern.changedCells(empty.modern, ship), changed: modern.changedCells(classic, ship) };
  game.expect('both graphics draw the ship at the same place', drawn.classic > 10 && drawn.modern > 10, drawn);
  game.expect('V changes the picture, also while paused', drawn.changed > 3, drawn);

  const after = await game.press('v');
  const difference = (await game.picture()).changedCells(classic, SPACE_VIEW);
  game.expect('V again brings the classic picture back', difference === 0, `${difference} cells`);
  game.expect('the game itself does not notice', JSON.stringify(after) === JSON.stringify(before), { before, after });

  await game.press('p');
  await game.press('Escape');
  await game.step(5);
  const end = await game.press('v');
  game.expect('V works on the end screen and does not leave it', end.over && end.screen === 'playing' && end.graphics === 'modern',
    { over: end.over, screen: end.screen, graphics: end.graphics });
}
