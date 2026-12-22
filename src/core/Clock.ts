/**
 * Frame timing — 60 frames per second, the vertical blanks of the original, and one drawing per
 * display refresh. How many game steps lie in these frames is up to the Pacer: when much is on the
 * screen, the original was slower than that.
 */

import { FRAME_MS } from '../constants';

/** Frames to catch up after a slow refresh. Time beyond that is dropped, e.g. in a hidden tab */
const MAX_FRAMES = 4;
/** A frame may end this much early (ms), so that jitter in the time of a refresh does not delay it */
const EARLY = 1;
/** Refresh intervals this close to a simple ratio of a frame count as exactly that ratio */
const TOLERANCE = 0.03;
/** Fastest display with a simple ratio: 240 Hz, 4 refreshes per frame */
const MAX_REFRESHES = 4;

export class Clock {
  private lastTime = 0;
  private accumulator = 0;
  private running = false;
  private onTick: () => void = () => {};
  private onFrame: (alpha: number) => void = () => {};
  private rafId = 0;

  /**
   * @param onTick The end of a frame, once per 16.67 ms
   * @param onFrame Draw, on every display refresh. `alpha` is the time since the last frame ended, 0 to 1 frame
   */
  start(onTick: () => void, onFrame: (alpha: number) => void): void {
    this.onTick = onTick;
    this.onFrame = onFrame;
    this.running = true;
    this.lastTime = performance.now();
    this.accumulator = 0;
    this.rafId = requestAnimationFrame(this.loop);
  }

  stop(): void {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private loop = (now: number): void => {
    if (!this.running) return;

    // The first refresh can carry a time from just before start()
    this.addTime(Math.max(0, now - this.lastTime));
    this.lastTime = now;

    for (let frames = 0; this.accumulator >= FRAME_MS - EARLY && this.running; frames++) {
      if (frames === MAX_FRAMES) {
        this.accumulator %= FRAME_MS;
        break;
      }
      this.accumulator -= FRAME_MS;
      this.onTick();
    }
    if (!this.running) return;

    this.onFrame(Math.min(1, Math.max(0, this.accumulator / FRAME_MS)));
    this.rafId = requestAnimationFrame(this.loop);
  };

  /**
   * On a display of 30, 60, 120, 180 or 240 Hz every frame should last equally many refreshes.
   * Exact times would not do that: they jitter, and 59.94 Hz slowly drifts against 60. So
   * there the time moves on an even grid.
   */
  private addTime(interval: number): void {
    const refreshes = Math.min(MAX_REFRESHES, Math.max(1, Math.round(FRAME_MS / interval)));
    const grid = FRAME_MS / refreshes;
    const even = Math.max(1, Math.round(interval / grid)) * grid;
    if (Math.abs(interval - even) <= even * TOLERANCE) {
      this.accumulator = Math.round(this.accumulator / grid) * grid + even;
    } else {
      this.accumulator += interval;
    }
  }
}
