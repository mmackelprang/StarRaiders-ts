import { LAYOUT, SPACE_VIEW } from '../driver.mjs';
import { keepCalm } from '../lib/play.mjs';

export const name = 'help';
export const stage = 2;
export const looks = 'both';

const BOTTOM = LAYOUT.spaceTop + LAYOUT.spaceHeight;
/** Where each look lists the keys during a mission, and what it leaves clear */
const PLACES = {
  classic: {
    keys: [{ top: LAYOUT.spaceTop, height: 48 }, { top: BOTTOM - 40, height: 40 }],
    clear: [{ top: LAYOUT.spaceTop + 64, height: 64 }], // Where the player aims
  },
  modern: {
    keys: [{ left: 0, width: 36, top: LAYOUT.spaceTop, height: 140 }, { left: 109, width: 51, top: LAYOUT.spaceTop, height: 140 }],
    clear: [
      { left: 37, width: 71, top: LAYOUT.spaceTop, height: 174 },
      { left: 88, width: 72, top: 190, height: 18 },
      { top: 156, height: 34 }, // The attack computer, and the warp energy, targets and systems of the chart
      { left: 0, width: 60, top: 190, height: 18 }, // Left out between these two: the chart's star date runs
    ],
  },
};
/** Text covers far more cells than anything that moves on a screen at rest */
const TEXT = 300;
/** Our sector on the chart flashes, and so does the level on the title screen */
const CYCLE = 120;

export async function run(game) {
  /** Look at the picture at the same point of every flashing */
  const lookAfter = async key => {
    await game.press(key);
    await game.step(CYCLE - 2);
    return game.picture();
  };
  /** Open and close the help on a screen that is at rest. Returns the open picture's difference in `places` */
  const tryHelp = async (where, key, places = {}) => {
    await game.step(CYCLE);
    const before = await game.picture();
    const open = await lookAfter(key);
    await game.screenshot(where);
    const closed = await lookAfter(key);
    const cells = Object.fromEntries(Object.entries({ all: [SPACE_VIEW], ...places })
      .map(([part, regions]) => [part, regions.map(region => open.changedCells(before, region))]));
    const left = closed.changedCells(before, SPACE_VIEW);
    const name = key === '?' ? '?' : 'F1';
    game.expect(`${where}: ${name} shows the help`, cells.all[0] >= TEXT, cells);
    game.expect(`${where}: ${name} hides it again`, left <= 20, `${left} cells`);
    return cells;
  };

  await game.open();
  const title = await game.picture();
  await tryHelp('title screen', '?');

  await game.start();
  await game.press('0');
  await game.step(100);
  for (const [key, view, helpKey] of [['f', 'front view', '?'], ['a', 'aft view', 'F1'], ['l', 'scan', '?'], ['g', 'chart', 'F1']]) {
    await game.press(key);
    await keepCalm(game, { z: { a: -7900, l: 22_000 }[key] });
    const cells = await tryHelp(view, helpKey, PLACES[game.graphics]);
    game.expect(`${view}: the keys are at the edges, the middle stays clear`,
      cells.keys.every(n => n >= TEXT / 2) && cells.clear.every(n => n <= 4), cells);
  }

  await game.press('f');
  await keepCalm(game);
  await game.press('p');
  await tryHelp('paused', '?');
  const paused = await game.state();
  game.expect('the help does not end the pause', paused.paused, paused.paused);
  await game.press('p');

  const before = await game.press('F1');
  const during = await game.step(20);
  game.expect('the game goes on behind the help', during.tick !== before.tick, [before.tick, during.tick]);
  const shields = await game.press('s');
  const fired = await game.press('Space');
  game.expect('the keys work while the help is open', shields.shieldsOn && fired.objects.slice(3).some(o => o.active),
    { shields: shields.shieldsOn, torpedoes: fired.objects.slice(3).map(o => o.active) });
  await game.press('s');

  // The help is still open. Compare the end with the end of a mission without help
  const end = async () => {
    await game.press('Escape');
    await game.step(CYCLE);
    return game.picture();
  };
  const withHelp = await end();
  await game.screenshot('closed by the end');
  await tryHelp('end screen', 'F1');
  await game.press('F1');
  await game.press('Space');
  const { screen } = await game.step(2);
  const back = (await game.picture()).changedCells(title, SPACE_VIEW);
  game.expect('returning to the title screen closes the help', screen === 'title' && back < 400, { screen, back });

  await game.start();
  const withoutHelp = await end();
  const different = withHelp.changedCells(withoutHelp, SPACE_VIEW);
  game.expect('the end of a mission closes the help', different < 200, `${different} cells`);
}
