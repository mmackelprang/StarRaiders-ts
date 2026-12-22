/**
 * Plays the game in a real browser page: real key presses, game steps on demand and
 * seeded randomness. Journeys use only this class, so how the game is drawn
 * and stored stays out of them.
 */

import { join } from 'node:path';
import { installEar } from './lib/ear.mjs';

/** The classic layout, which every graphics mode keeps: title bar, space view, status bar */
export const LAYOUT = { width: 160, height: 224, spaceTop: 16, spaceHeight: 192 };
export const SPACE_VIEW = { top: LAYOUT.spaceTop, height: LAYOUT.spaceHeight };
export const LEVELS = ['novice', 'pilot', 'warrior', 'commander'];

/** Colour difference (sum of R, G and B) that counts as "drawn differently" */
const VISIBLE_DIFFERENCE = 60;

/** The game's picture, reduced to the classic 160x224 layout whatever its real resolution */
export class Picture {
  constructor(rgb) { this.rgb = rgb; }

  static #difference(a, b) {
    return Math.abs((a >> 16) - (b >> 16)) + Math.abs((a >> 8 & 255) - (b >> 8 & 255)) +
      Math.abs((a & 255) - (b & 255));
  }

  #region({ left = 0, top = 0, width = LAYOUT.width, height = LAYOUT.height } = {}) {
    const cells = [];
    for (let row = Math.max(0, top); row < Math.min(LAYOUT.height, top + height); row++) {
      for (let col = Math.max(0, left); col < Math.min(LAYOUT.width, left + width); col++) {
        cells.push(row * LAYOUT.width + col);
      }
    }
    return cells;
  }

  /** The commonest colour of a region */
  background(region) {
    const counts = new Map();
    for (const c of this.#region(region)) counts.set(this.rgb[c], (counts.get(this.rgb[c]) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1])[0][0];
  }

  /** How many cells stand out from the region's commonest colour */
  drawnCells(region) {
    if (this.#region(region).length === 0) return 0; // Outside the picture
    const background = this.background(region);
    return this.#region(region).filter(c => Picture.#difference(this.rgb[c], background) > VISIBLE_DIFFERENCE).length;
  }

  /** How many cells look different in another picture */
  changedCells(other, region) {
    return this.#region(region)
      .filter(c => Picture.#difference(this.rgb[c], other.rgb[c]) > VISIBLE_DIFFERENCE).length;
  }
}

/** The region of the picture around an object from state().objects */
export function around(object, size = 14) {
  return {
    left: object.column - size / 2,
    top: LAYOUT.spaceTop + 2 * object.row - size / 2,
    width: size,
    height: size,
  };
}

/**
 * Runs inside the page. Moves every meteor aside. One that comes straight at a ship with its shields
 * down ends the mission, as in the original (asm 3909-3966), whatever the journey is about: about
 * one in 250 does. So only journeys that say `export const meteors = true` meet them
 */
function keepMeteorsAway() {
  const uat = window.__uat;
  uat.everyFrame(() => {
    const { active, kind, x } = uat.snapshot().objects[2];
    if (active && kind === 'meteor' && Math.abs(x) < 10_000) uat.set({ objects: { 2: { x: -15_000 } } });
  });
}

export class Game {
  checks = [];
  screenshots = [];
  /** Remarks for the report that are not about the game */
  notes = [];
  /** Errors that the page reported */
  pageErrors = [];
  /** Game steps played since the journey began */
  frames = 0;
  /** Optional function (state, steps) that sees the state after every step */
  onStep = null;

  constructor(page, { url, seed, name, resultsDir, graphics = 'classic', meteors = false }) {
    Object.assign(this, { page, url, seed, name, resultsDir, graphics, meteors });
  }

  // --- Listening ---

  /** Notice from the next open() on what the page plays. This sees requests to the browser, not real sound */
  async listen() {
    await this.page.addInitScript(installEar);
    this.isListening = true;
  }

  /** What was audible in each frame since the last call: lists of {kind: 'tone' | 'noise', hz, level} */
  async sounds() {
    return this.page.evaluate(() => window.__ear.takeFrames());
  }

  // --- Starting ---

  /** Load the page until the game runs. Fails at once when a file of the game cannot be fetched */
  async #load() {
    let onFailure;
    const failure = new Promise((_, reject) => {
      onFailure = request => reject(new Error(`${request.failure()?.errorText} at ${request.url()}`));
    });
    this.page.on('requestfailed', onFailure);
    const loaded = async () => {
      await this.page.goto(`${this.url}?uat`);
      await this.page.waitForFunction(() => window.__uat);
      await this.page.evaluate(() => document.fonts.ready.then(() => {})); // Or text would change between two pictures
    };
    try {
      await Promise.race([loaded(), failure]);
    } finally {
      this.page.off('requestfailed', onFailure);
    }
  }

  /** Load the page and stop its clock. Every open starts from the same seed */
  async open(seed = this.seed) {
    try {
      await this.#load();
    } catch (error) {
      // Nothing has been played yet, so trying once more cannot hide a bug of the game
      if (this.frames > 0 || !/net::ERR_/.test(error.message)) throw error;
      this.notes.push(`The first page load failed and was repeated: ${error.message.split('\n')[0]}`);
      await this.page.waitForTimeout(200); // For the browser's own message about it
      this.pageErrors.length = 0;
      await this.#load();
    }
    await this.page.evaluate(n => { window.__uat.freeze(true); window.__uat.seed(n); }, seed);
    if (this.isListening) await this.page.evaluate(() => window.__ear.followFrames(window.__uat));
    if (!this.meteors) await this.page.evaluate(keepMeteorsAway);
    let state = await this.step(1);
    // The game remembers the choice when the page is loaded again
    if (state.graphics !== this.graphics) state = await this.press('v');
    if (state.graphics !== this.graphics) throw new Error(`V did not switch to ${this.graphics} graphics`);
    return state;
  }

  /** From a fresh page to the first frames of a mission, the way a player does it */
  async start({ level = 'novice', seed } = {}) {
    await this.open(seed);
    for (let i = 0; i < LEVELS.indexOf(level); i++) {
      await this.press('ArrowRight');
      await this.step(16); // The title screen ignores repeats for 15 frames
    }
    const state = await this.press('Space');
    if (state.screen !== 'playing') throw new Error(`Space on the title screen led to '${state.screen}'`);
    return state;
  }

  /** How long the game has been running, in frames of 1/60 second. A step takes 1 to 5 of them */
  async clock() {
    return this.page.evaluate(() => window.__uat.frames());
  }

  /** Start the game's randomness again, as when the page was opened */
  async reseed() {
    await this.page.evaluate(n => window.__uat.seed(n), this.seed);
  }

  // --- Playing. Each of these returns the state afterwards ---

  /** Tap a key: down for one step, then up for one. On screens that stand still a step is a frame */
  async press(key) {
    await this.page.keyboard.down(key);
    await this.step(1);
    await this.page.keyboard.up(key);
    return this.step(1);
  }

  async hold(key, frames) {
    await this.page.keyboard.down(key);
    const state = await this.step(frames);
    await this.page.keyboard.up(key);
    return state;
  }

  async step(frames = 1) {
    const state = await this.page.evaluate(n => {
      window.__uat.step(n);
      return window.__uat.snapshot();
    }, frames);
    this.frames += frames;
    this.onStep?.(state, frames);
    return state;
  }

  /** Step until the condition holds. Returns that state, or null after maxFrames */
  async until(condition, maxFrames, every = 1) {
    let state = await this.state();
    for (let f = 0; f < maxFrames && !condition(state); f += every) state = await this.step(every);
    return condition(state) ? state : null;
  }

  /** Step until the condition holds. Returns the states {before, after} that frame, or null */
  async moment(condition, maxFrames) {
    let before = await this.state();
    for (let f = 0; f < maxFrames; f++) {
      const after = await this.step(1);
      if (condition(after)) return { before, after };
      before = after;
    }
    return null;
  }

  async state() {
    return this.page.evaluate(() => window.__uat.snapshot());
  }

  /** Arrange a situation. Never for the behaviour under test */
  async set(partial) {
    await this.page.evaluate(p => window.__uat.set(p), partial);
  }

  /** A standard gamepad, or null to unplug it. The browser API is simulated */
  async gamepad(pad) {
    await this.page.evaluate(p => {
      const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: p?.buttons?.includes(i) ?? false }));
      navigator.getGamepads = () => [p && { axes: p.axes ?? [0, 0], buttons }];
    }, pad);
  }

  // --- Looking ---

  /** What the player sees now, taken from a real screenshot */
  async picture() {
    // Every graphics mode must keep its picture on the box of this canvas
    const clip = await this.page.locator('#screen').boundingBox();
    if (!clip) throw new Error('The game canvas is not visible');
    const png = (await this.page.screenshot({ clip })).toString('base64');
    const rgb = await this.page.evaluate(async ({ data, width, height }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const context = new OffscreenCanvas(width, height).getContext('2d');
      context.drawImage(image, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, width, height).data;
      return Array.from({ length: width * height }, (_, i) =>
        (pixels[i * 4] << 16) | (pixels[i * 4 + 1] << 8) | pixels[i * 4 + 2]).join(); // Text travels much faster than a list
    }, { data: png, width: LAYOUT.width, height: LAYOUT.height });
    return new Picture(rgb.split(',').map(Number));
  }

  async screenshot(name) {
    const file = `${this.name}-${name}.png`.replaceAll(' ', '-');
    await this.page.screenshot({ path: join(this.resultsDir, file) });
    this.screenshots.push(file);
  }

  // --- Reporting ---

  #record(check) {
    if (this.checks.some(c => c.label === check.label)) throw new Error(`Two checks named '${check.label}'`);
    this.checks.push(check);
  }

  /** Record a check and carry on. Returns whether it passed */
  expect(label, condition, detail) {
    this.#record({
      label,
      status: condition ? 'pass' : 'fail',
      detail: typeof detail === 'string' ? detail : JSON.stringify(detail),
    });
    return Boolean(condition);
  }

  /** Say that checks were skipped, and why: a reason, or the label of the check that blocks them */
  cannotCheck(labels, because) {
    for (const label of [labels].flat()) this.#record({ label, status: 'not checked', because });
  }
}
