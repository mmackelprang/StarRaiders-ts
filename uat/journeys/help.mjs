import { LAYOUT, SPACE_VIEW } from '../driver.mjs';
import { keepCalm, selectSector } from '../lib/play.mjs';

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
      { top: 156, height: 34 }, // The attack computer
      { left: 0, width: 60, top: 190, height: 18 },
    ],
  },
};
/** The same on the Galactic Chart, where nothing may hide the values. Its star date runs, so that is left out here */
const CHART_PLACES = {
  classic: {
    keys: [{ top: 16, height: 14 }, { top: 160, height: 16 }, { top: 200, height: 24 }],
    clear: [{ top: 176, height: 16 }],
  },
  modern: {
    keys: [{ top: 205, height: 17 }],
    clear: [{ top: 16, height: 176 }],
  },
};
const CHART_VIEW = { top: LAYOUT.spaceTop, height: LAYOUT.height - LAYOUT.spaceTop };
/** Without the empty line below the last letters, into which this small picture blurs the help */
const VALUES = { top: 176, height: 23 };
/** Corners, and sectors that leave three equal gaps in the classic grid */
const TARGETS = [0, 15, 112, 127, 68, 75];
/** Text covers far more cells than anything that moves on a screen at rest */
const TEXT = 300;
/** Our sector on the chart flashes, and so does the level on the title screen */
const CYCLE = 120;
/** The star date runs on. From here it is the same after every CYCLE */
const MIDNIGHT = { starDate: 0, clockTimer: 40 };

/** Aim with the help open. In a pause nothing moves, so that only the help makes a difference */
async function planWarps(game) {
  const cellsAround = sector => [
    { left: 16, width: 128, top: 32 + (sector >> 4) * 16, height: 16 },
    { left: 16 + (sector & 15) * 8, width: 8, top: 32, height: 128 },
  ];
  await game.press('F1');
  for (const target of TARGETS) {
    const { sector } = await selectSector(game, target);
    await game.press('p');
    const open = await game.picture();
    await game.screenshot(`chart, target ${target}`);
    await game.press('F1');
    const closed = await game.picture();
    await game.press('F1');
    await game.press('p');
    const hidden = [...cellsAround(sector), ...cellsAround(target), VALUES].map(r => open.changedCells(closed, r));
    const shown = open.changedCells(closed, CHART_VIEW);
    game.expect(`chart: the help hides nothing in the rows and columns of both markers, nor the values: target ${target}`,
      shown >= TEXT && hidden.every(n => n === 0), { shown, hidden });
  }
  await game.press('F1');
}

export async function run(game) {
  /** Look at the picture at the same point of every flashing */
  const lookAfter = async key => {
    await game.set(MIDNIGHT);
    await game.press(key);
    await game.step(CYCLE - 2);
    return game.picture();
  };
  /** Open and close the help on a screen that is at rest. Returns the open picture's difference in `places` */
  const tryHelp = async (where, key, places = {}, view = SPACE_VIEW) => {
    await game.set(MIDNIGHT);
    await game.step(CYCLE);
    const before = await game.picture();
    const open = await lookAfter(key);
    await game.screenshot(where);
    const closed = await lookAfter(key);
    const cells = Object.fromEntries(Object.entries({ all: [view], ...places })
      .map(([part, regions]) => [part, regions.map(region => open.changedCells(before, region))]));
    const left = closed.changedCells(before, view);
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
  for (const [key, view, helpKey] of [['f', 'front view', '?'], ['a', 'aft view', 'F1'], ['l', 'scan', '?']]) {
    await game.press(key);
    await keepCalm(game, { z: { a: -7900, l: 22_000 }[key] });
    const cells = await tryHelp(view, helpKey, PLACES[game.graphics]);
    game.expect(`${view}: the keys are at the edges, the middle stays clear`,
      cells.keys.every(n => n >= TEXT / 2) && cells.clear.every(n => n <= 4), cells);
  }

  await game.press('g');
  const chart = await tryHelp('chart', 'F1', CHART_PLACES[game.graphics], CHART_VIEW);
  game.expect('chart: the keys are around the grid, and the values stay clear',
    chart.keys.every(n => n >= TEXT / 3) && chart.clear.every(n => n <= 4), chart);
  await planWarps(game);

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
