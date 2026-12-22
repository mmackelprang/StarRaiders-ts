export const name = 'resize';
export const stage = 1;
export const looks = 'both';

export async function run(game) {
  await game.start();
  for (const [width, height] of [[1920, 1080], [600, 400], [400, 900]]) {
    await game.page.setViewportSize({ width, height });
    // The browser reports the new size, which clears the canvas, just before it displays a frame
    await game.page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    await game.step(5);
    const box = await game.page.locator('#screen').boundingBox();
    game.expect(`the game fits a ${width}x${height} window`,
      box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height, box);
    const cells = (await game.picture()).drawnCells({ top: 208 });
    game.expect(`the status bar is still drawn at ${width}x${height}`, cells > 50, cells);
    await game.screenshot(`${width}x${height}`);
  }
}
