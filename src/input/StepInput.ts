/**
 * Collects the input of all frames that a game step lasts, so that a short tap during a long step
 * is not lost. Pause and abort do not wait for the step.
 */

import { GameState } from '../core/GameState';
import { WORKS_WHILE_PAUSED, processCommands } from '../game/Commands';
import { GameCommand } from '../types';
import { InputState } from './InputState';

export class StepInput {
  private commands: GameCommand[] = [];
  /** The trigger went down since the last step */
  private isPressed = false;
  private isHeld = true;
  /** Last direction since the last step, and the one held now */
  private pushed = { x: 0, y: 0 };
  private held = { x: 0, y: 0 };

  /** For a new mission. The press that starts it does not fire */
  reset(): void {
    this.commands = [];
    this.isPressed = false;
    this.isHeld = true;
    this.pushed = { x: 0, y: 0 };
    this.held = { x: 0, y: 0 };
  }

  /** Take over what the devices say in one frame */
  collect(input: InputState, state: GameState): void {
    for (const command of input.commands) {
      if (WORKS_WHILE_PAUSED.includes(command)) processCommands(state, [command]);
      else if (!state.isPaused) this.commands.push(command);
    }
    const isNewPress = input.trigger && !this.isHeld;
    this.isHeld = input.trigger;
    this.held = { x: input.joystickX, y: input.joystickY };
    if (state.isPaused) return;
    if (isNewPress) this.isPressed = true;
    if (this.held.x !== 0) this.pushed.x = this.held.x;
    if (this.held.y !== 0) this.pushed.y = this.held.y;
  }

  /** The input for the game step that starts now */
  take(state: GameState): InputState {
    const step = new InputState();
    step.commands = this.commands;
    step.trigger = this.isHeld || this.isPressed;
    step.joystickX = this.held.x || this.pushed.x;
    step.joystickY = this.held.y || this.pushed.y;
    // Only here is it known whether the trigger was released in between
    if (this.isPressed) state.oldTrig0 = 1;
    else if (this.isHeld && state.oldTrig0 === 1) state.oldTrig0 = 0;

    this.commands = [];
    this.isPressed = false;
    this.pushed = { x: 0, y: 0 };
    return step;
  }
}
