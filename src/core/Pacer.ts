/**
 * Decides when game steps run, at the pace of the original.
 *
 * The ROM starts a game loop as soon as the last one is finished, but not before a vertical blank
 * has passed since that one started (asm lines 3158-3162). The blank only sets a flag. So a loop
 * of 0.7 frames lasts a whole frame, and one of 1.35 frames lasts 1.35 frames: the next one starts
 * in the middle of a frame.
 *
 * Frames come from the Clock, the length of a step from the state of the game (Pace.ts). Neither
 * the speed of the computer nor the display changes which steps lie between two frames.
 */

import { FRAME } from './Pace';

export interface PacerHost {
  /** False on the title screen and while the game is paused: frames go on, steps wait */
  isRunning(): boolean;
  /** Run one game step, and return its work in cycles */
  step(): number;
  /** What happens 60 times a second, whatever the pace of the game */
  blank(): void;
}

export class Pacer {
  // Times in cycles from the start of the present frame
  private start = 0;
  private due = 0;

  constructor(private readonly host: PacerHost) {}

  /** The next step is due at once, e.g. at the start of a mission */
  reset(): void {
    this.start = this.due = 0;
  }

  /** Play the present frame to its end, up to and including the vertical blank */
  runFrame(): void {
    this.runUntil(1);
    if (this.host.isRunning()) {
      this.start -= FRAME;
      this.due -= FRAME;
    }
    this.host.blank();
  }

  /** Run the step that is due up to a point in the present frame, 0 to 1. There is one at most */
  runUntil(alpha: number): void {
    if (!this.host.isRunning() || this.due >= FRAME || this.due > alpha * FRAME) return;
    this.start = this.due;
    this.due = this.start + Math.max(FRAME - this.start, this.host.step());
  }

  /** How much of the present step has passed at a point in the frame, 0 to 1. Stands still in a pause */
  progress(alpha: number): number {
    const now = this.host.isRunning() ? alpha * FRAME : 0;
    return this.due > this.start ? Math.min(1, Math.max(0, (now - this.start) / (this.due - this.start))) : 1;
  }

  /** For tests that play step by step: go on to the end of the next step, or by a frame if there is none */
  advance(): void {
    if (this.host.isRunning() && this.due < FRAME) {
      this.runUntil(1);
      return;
    }
    this.runFrame();
    if (this.host.isRunning()) this.advance();
  }
}
