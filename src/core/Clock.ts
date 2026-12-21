/**
 * Frame timing — 60fps RAF (requestAnimationFrame) loop.
 *
 * Each frame = 1 game loop iteration.
 * Dropped frames slow the game, matching original Atari behavior.
 */

import { FRAME_MS } from '../constants';

export class Clock {
  private lastTime = 0;
  private accumulator = 0;
  private running = false;
  private callback: (() => void) | null = null;
  private rafId = 0;

  /** Start the frame loop, calling `onTick` once per 16.67ms */
  start(onTick: () => void): void {
    this.callback = onTick;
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

    const delta = now - this.lastTime;
    this.lastTime = now;
    this.accumulator += delta;

    // Process one tick per FRAME_MS (~16.67ms)
    // If behind, only process one frame (dropped frames = slower game)
    if (this.accumulator >= FRAME_MS) {
      this.accumulator -= FRAME_MS;
      // Cap accumulator to prevent spiral of death
      if (this.accumulator > FRAME_MS * 3) {
        this.accumulator = 0;
      }
      this.callback?.();
    }

    this.rafId = requestAnimationFrame(this.loop);
  };
}
