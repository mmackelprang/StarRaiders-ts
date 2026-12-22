import { LAYOUT } from '../driver.mjs';
import { keepCalm } from '../lib/play.mjs';

export const name = 'pause';
export const stage = 1;
export const looks = 'both';

/** Everything a player might press, apart from P, Escape and the help keys */
const OTHER_KEYS = [...'0123456789falgsctmhx', 'Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
/** Where each look says PAUSED */
const WORD = {
  classic: { top: 0, height: LAYOUT.spaceTop },
  modern: { left: 50, width: 60, top: LAYOUT.height / 2 - 8, height: 16 },
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export async function run(game) {
  await game.start();
  await game.press('4');
  await keepCalm(game);
  await game.step(100); // At 8 KM a frame, and no message is left
  const bare = await game.picture();

  const paused = await game.press('p');
  game.expect('P pauses', paused.paused, paused.paused);
  const cells = (await game.picture()).changedCells(bare, WORD[game.graphics]);
  game.expect('PAUSED is shown', paused.message === 'PAUSED' && cells > 50, { message: paused.message, cells });
  await game.screenshot('paused');
  const waited = await game.step(200);
  game.expect('nothing changes while paused', same(waited, paused), { ticks: [paused.tick, waited.tick] });

  const changedBy = [];
  for (const key of OTHER_KEYS) {
    if (!same(await game.press(key), paused)) changedBy.push(key);
  }
  game.expect('other keys do nothing while paused', changedBy.length === 0, changedBy);

  // Space also stays down while the game resumes: that press does not count either
  await game.page.keyboard.down('Space');
  await game.step(3);
  await game.press('p');
  const resumed = await game.step(10);
  await game.page.keyboard.up('Space');
  game.expect('P again resumes', !resumed.paused && resumed.tick !== paused.tick && resumed.message !== 'PAUSED',
    { paused: resumed.paused, message: resumed.message });
  const kept = ['view', 'targetSpeed', 'speed', 'shieldsOn', 'computerOn', 'trackingOn', 'warp', 'warpMarker', 'message'];
  const changed = kept.filter(field => !same(resumed[field], field === 'message' ? null : paused[field]));
  game.expect('keys pressed while paused have no effect afterwards',
    changed.length === 0 && !resumed.objects.slice(3).some(o => o.active),
    { changed, torpedoes: resumed.objects.slice(3).map(o => o.active) });

  await game.step(1);
  const fired = await game.press('Space');
  game.expect('the controls work again', fired.objects.slice(3).some(o => o.active), fired.objects.slice(3));

  await game.press('p');
  const ended = await game.press('Escape');
  game.expect('Escape ends a paused mission', ended.over && ended.result === 'aborted' && !ended.paused,
    { over: ended.over, result: ended.result, paused: ended.paused });
}
