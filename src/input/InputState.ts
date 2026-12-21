/**
 * Unified input state — combines keyboard and gamepad into a single interface.
 */

import { GameCommand } from '../types';

export class InputState {
  /** Joystick X direction: -1=left, 0=center, 1=right */
  joystickX = 0;
  /**
   * Joystick Y direction: -1=up, 0=center, 1=down, as on Atari hardware
   * (PORTA bit 0 is up; the comment at STICKINCTAB, asm line 10570, is wrong)
   */
  joystickY = 0;
  /** Trigger (fire button) pressed this frame */
  trigger = false;
  /** The key that starts a mission from the title screen was pressed this frame */
  start = false;
  /** Commands of this frame, in the order in which their keys were pressed */
  commands: GameCommand[] = [];

  /** Reset per-frame transient state */
  resetFrame(): void {
    this.commands = [];
    this.trigger = false;
    this.start = false;
  }
}
