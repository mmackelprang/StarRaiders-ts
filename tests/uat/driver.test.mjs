import { describe, expect, it, vi } from 'vitest';
import { Game, LAYOUT, Picture } from '../../uat/driver.mjs';
import { markdown } from '../../uat/lib/report.mjs';

/** A page whose first loads fail with the given messages */
function gameWith(...failures) {
  const goto = vi.fn(async () => { if (failures.length) throw new Error(failures.shift()); });
  const page = { goto, on: vi.fn(), off: vi.fn(), waitForTimeout: async () => {}, waitForFunction: async () => {}, evaluate: async () => ({ graphics: 'classic' }) };
  return { goto, game: new Game(page, { url: 'http://x/', seed: 7, name: 'test', resultsDir: '.' }) };
}

const REFUSED = 'page.goto: net::ERR_CONNECTION_REFUSED at http://x/\nCall log:';

describe('loading the page', () => {
  it('leaves no note when it works', async () => {
    const { game, goto } = gameWith();
    await game.open();
    expect(goto).toHaveBeenCalledTimes(1);
    expect(game.notes).toEqual([]);
  });

  it('repeats a failed connection once, and says so in the report', async () => {
    const { game, goto } = gameWith(REFUSED);
    await game.open();
    expect(goto).toHaveBeenCalledTimes(2);
    const journey = { name: 'test', stage: 1, seed: 7, status: 'pass', seconds: 1, checks: [], screenshots: [], notes: game.notes };
    const report = markdown({ date: 'today', filters: {}, seconds: 1, journeys: [journey] });
    expect(report).toMatch(/## Notes\n\n- test: The first page load failed and was repeated: .*REFUSED/);
  });

  it('also repeats it when only a file of the game is missing, and forgets the error of that load', async () => {
    const { game, goto } = gameWith();
    goto.mockImplementationOnce(async () => {
      game.pageErrors.push('Failed to load resource: net::ERR_CONNECTION_FAILED');
      const [, onFailure] = game.page.on.mock.calls[0];
      onFailure({ url: () => 'http://x/a.ts', failure: () => ({ errorText: 'net::ERR_CONNECTION_FAILED' }) });
      await new Promise(() => {});
    });
    await game.open();
    expect(goto).toHaveBeenCalledTimes(2);
    expect(game.notes).toEqual(['The first page load failed and was repeated: net::ERR_CONNECTION_FAILED at http://x/a.ts']);
    expect(game.pageErrors).toEqual([]);
  });

  it('gives up after the second failure, on any other error, and once the game has been played', async () => {
    await expect(gameWith(REFUSED, REFUSED).game.open()).rejects.toThrow(/REFUSED/);
    const slow = gameWith('Timeout 30000ms exceeded');
    await expect(slow.game.open()).rejects.toThrow(/Timeout/);
    expect(slow.goto).toHaveBeenCalledTimes(1);

    const { game, goto } = gameWith();
    await game.open();
    goto.mockRejectedValueOnce(new Error(REFUSED));
    await expect(game.open()).rejects.toThrow(/REFUSED/);
  });
});

it('draws nothing outside the picture', () => {
  const picture = new Picture(Array(LAYOUT.width * LAYOUT.height).fill(0));
  expect(picture.drawnCells({ top: LAYOUT.height + 9, height: 5 })).toBe(0);
});
