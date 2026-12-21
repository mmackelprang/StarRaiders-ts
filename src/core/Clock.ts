/**
 * Frame timing — 60 game steps per second, and one drawing per display refresh.
 */

import { FRAME_MS } from '../constants';

/** Steps to catch up after a slow refresh. Time beyond that is dropped, e.g. in a hidden tab */
const MAX_STEPS = 4;

export class Clock {
  private lastTime = 0;
  private accumulator = 0;
  private running = false;
  private onTick: () => void = () => {};
  private onFrame: (alpha: number) => void = () => {};
  private rafId = 0;

  /**
   * @param onTick One game step, once per 16.67 ms
   * @param onFrame Draw, on every display refresh. `alpha` is the time since the last step, 0 to 1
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
    this.accumulator += Math.max(0, now - this.lastTime);
    this.lastTime = now;

    for (let steps = 0; this.accumulator >= FRAME_MS && this.running; steps++) {
      if (steps === MAX_STEPS) {
        this.accumulator %= FRAME_MS;
        break;
      }
      this.accumulator -= FRAME_MS;
      this.onTick();
    }
    if (!this.running) return;

    this.onFrame(this.accumulator / FRAME_MS);
    this.rafId = requestAnimationFrame(this.loop);
  };
}
