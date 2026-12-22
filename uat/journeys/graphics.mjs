import { around, SPACE_VIEW } from '../driver.mjs';
import { endFight, placeZylon, selectSector } from '../lib/play.mjs';

export const name = 'graphics';
export const stage = 3;

/** Pause, open the help and switch graphics back and forth: every picture must be the same as the first time */
async function expectNoLeftovers(game, where, keys) {
  for (const key of keys) await game.press(key);
  await game.press('p');
  await game.step(30); // Fades are over
  const seen = {};
  const differences = {};
  let isHelpOpen = false;
  for (const [look, help] of [['classic', false], ['modern', false], ['modern', true], ['classic', true], ['classic', false], ['modern', false], ['classic', false]]) {
    const { graphics } = await game.state();
    if (graphics !== look) await game.press('v');
    if (help !== isHelpOpen) await game.press('F1');
    isHelpOpen = help;
    await game.step(30);
    const picture = await game.picture();
    const name = `${look}${help ? ' with help' : ''}`;
    if (seen[name]) differences[name] = (differences[name] ?? 0) + picture.changedCells(seen[name]);
    seen[name] ??= picture;
  }
  const helpCells = ['classic', 'modern'].map(look => seen[`${look} with help`].changedCells(seen[look]));
  game.expect(`${where}: switching graphics and help leaves nothing behind`,
    Object.values(differences).every(n => n === 0) && helpCells.every(n => n > 300), { differences, helpCells });
  await game.press('p');
}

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
  await placeZylon(game, { x: 0, y: 40, z: 40_000 }); // Too far to be seen
  await game.step(2);
  const empty = {};
  for (const look of ['modern', 'classic']) {
    await game.press('v');
    empty[look] = await game.picture();
  }
  await placeZylon(game, { x: 0, y: 40, z: 400 });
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
  const { sector } = await game.state();
  await endFight(game);
  await expectNoLeftovers(game, 'chart', ['g']);
  await expectNoLeftovers(game, 'scan', ['l']);
  await expectNoLeftovers(game, 'aft view', ['a']);
  await selectSector(game, sector ^ 1);
  await game.press('f');
  await game.press('h');
  await game.step(200);
  await expectNoLeftovers(game, 'warp', []);

  await game.press('Escape');
  await game.step(5);
  const end = await game.press('v');
  game.expect('V works on the end screen and does not leave it', end.over && end.screen === 'playing' && end.graphics === 'modern',
    { over: end.over, screen: end.screen, graphics: end.graphics });
}
