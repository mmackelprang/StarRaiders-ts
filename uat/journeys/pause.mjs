export const name = 'pause';
export const stage = 1;

export async function run(game) {
  await game.start();
  await game.step(30);
  const before = await game.press('p');
  game.expect('P pauses', before.paused);
  const after = await game.step(200);
  game.expect('nothing changes while paused', JSON.stringify(after) === JSON.stringify(before),
    { ticks: [before.tick, after.tick], energy: [before.energy, after.energy] });
  await game.screenshot('paused');

  await game.press('p');
  const resumed = await game.step(10);
  game.expect('P again resumes', !resumed.paused && resumed.tick !== before.tick, resumed.tick);
}
