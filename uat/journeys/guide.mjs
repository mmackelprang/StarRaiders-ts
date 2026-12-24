export const name = 'guide';
export const stage = 3;

/** The "How to play" button opens the player guide over the game, and back is one key or click */
export async function run(game) {
  const { page } = game;
  const button = page.locator('#guide-button');
  const panel = page.locator('#guide-panel');
  const guide = page.frameLocator('#guide-panel iframe');
  const isOpen = () => panel.isVisible();
  // The guide closes by a message to the game page, which arrives a moment later
  const closing = () => panel.waitFor({ state: 'hidden', timeout: 2000 }).catch(() => {});

  await game.open();
  game.expect('the title screen shows the button', await button.isVisible(), null);

  await button.click();
  await guide.locator('table.controls').first().waitFor();
  const back = await guide.locator('header a.play').innerText();
  const tables = await guide.locator('table.controls').count();
  const keys = await guide.locator('table.controls kbd').allInnerTexts();
  game.expect('the button opens the guide, with a way back and the controls',
    (await isOpen()) && back === 'Back to the game' && tables >= 5 && keys.includes('Space'), { back, tables });
  await game.screenshot('guide-open');

  // A gamepad waits too: its button would start a mission behind the guide
  await game.gamepad({ buttons: [0] });
  let state = await game.step(5);
  await game.gamepad({ buttons: [] });
  state = await game.step(2);
  game.expect('a gamepad button does nothing while the guide is open', state.screen === 'title', state.screen);

  await page.keyboard.press('Escape');
  await closing();
  state = await game.step(1);
  game.expect('Esc closes the guide and stays on the title screen', !(await isOpen()) && state.screen === 'title',
    { open: await isOpen(), screen: state.screen });

  state = await game.press('Space');
  game.expect('Space still starts the mission: the button has not kept the focus', state.screen === 'playing', state.screen);
  await game.step(5);
  game.expect('the button stays off the view while flying', !(await button.isVisible()), null);

  await game.press('p');
  const whilePaused = await button.isVisible();
  await game.press('p');
  await game.press('F1');
  const withHelp = await button.isVisible();
  game.expect('the button shows while paused and with the help open', whilePaused && withHelp, { whilePaused, withHelp });

  await button.click();
  await guide.locator('h2').first().waitFor();
  const opened = await game.step(1);
  const later = await game.step(30);
  game.expect('the mission waits while the guide is open', opened.paused && later.tick === opened.tick,
    { paused: opened.paused, ticks: [opened.tick, later.tick] });
  await game.gamepad({ buttons: [0], axes: [1, 0] });
  await game.step(5);
  await game.gamepad({ buttons: [] });
  await game.step(2);

  await page.keyboard.press('Escape');
  await closing();
  state = await game.step(1);
  game.expect('Esc in the guide goes back to the mission, which goes on',
    !(await isOpen()) && state.screen === 'playing' && !state.over && !state.paused,
    { open: await isOpen(), over: state.over, result: state.result, paused: state.paused });
  state = await game.step(3);
  game.expect('a gamepad pressed while the guide was open fires nothing afterwards',
    !state.objects.slice(3).some(o => o.active), state.objects.slice(3).map(o => o.active));
  await game.gamepad(null);

  await game.press('p');
  await button.click();
  await guide.locator('footer a.play').click();
  await closing();
  state = await game.step(1);
  game.expect('the guide\'s own button goes back too, and a pause of the player stays',
    !(await isOpen()) && state.screen === 'playing' && state.paused, { open: await isOpen(), paused: state.paused });

  await page.goto(page.url().replace(/\/(\?.*)?$/, '/guide.html'));
  const play = page.locator('header a.play');
  game.expect('the guide on its own page links to the game',
    (await play.innerText()) === 'Play the game' && (await play.getAttribute('href')) === './', await play.innerText());
}
