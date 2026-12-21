/**
 * Playwright script to capture screenshots of all game views.
 */
import { chromium } from 'playwright';

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 960, height: 768 } });
  await page.goto('http://localhost:5173');

  // Wait for canvas
  await page.waitForSelector('#screen', { timeout: 5000 });
  await page.waitForTimeout(1000);

  // Screenshot title screen
  await page.screenshot({ path: 'screenshots/01-title-screen.png' });

  // Cycle difficulty with right arrow
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'screenshots/02-title-pilot.png' });

  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'screenshots/03-title-warrior.png' });

  // Start game with space
  await page.keyboard.press('Space');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'screenshots/04-front-view.png' });

  // Press A for aft view
  await page.keyboard.press('a');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'screenshots/05-aft-view.png' });

  // Press L for long-range scan
  await page.keyboard.press('l');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'screenshots/06-lrs-view.png' });

  // Press G for galactic chart
  await page.keyboard.press('g');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'screenshots/07-galactic-chart.png' });

  // Back to front, enable shields
  await page.keyboard.press('f');
  await page.waitForTimeout(200);
  await page.keyboard.press('s');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'screenshots/08-shields-on.png' });

  // Enable computer, set speed
  await page.keyboard.press('c');
  await page.waitForTimeout(200);
  await page.keyboard.press('5');
  await page.waitForTimeout(2000);
  await page.screenshot({ path: 'screenshots/09-front-combat.png' });

  await browser.close();
  console.log('Screenshots saved to screenshots/');
})();
