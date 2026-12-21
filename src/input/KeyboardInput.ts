/**
 * Keyboard input — maps keys to joystick directions and game commands.
 *
 * Default mapping:
 *   Arrow keys / WASD → joystick
 *   Space → trigger (fire)
 *   0-9 → speed commands
 *   F, A, L, G → view switches
 *   T, S, C, H, M, P → game functions
 *   V → classic or modern graphics
 */

import { InputState } from './InputState';
import { GameCommand } from '../types';

const KEY_MAP: Record<string, GameCommand> = {
  'Digit0': GameCommand.Speed0,
  'Digit1': GameCommand.Speed1,
  'Digit2': GameCommand.Speed2,
  'Digit3': GameCommand.Speed3,
  'Digit4': GameCommand.Speed4,
  'Digit5': GameCommand.Speed5,
  'Digit6': GameCommand.Speed6,
  'Digit7': GameCommand.Speed7,
  'Digit8': GameCommand.Speed8,
  'Digit9': GameCommand.Speed9,
  'KeyF': GameCommand.FrontView,
  'KeyA': GameCommand.AftView,
  'KeyL': GameCommand.LongRangeScanView,
  'KeyG': GameCommand.GalacticChartView,
  'KeyT': GameCommand.Tracking,
  'KeyS': GameCommand.Shields,
  'KeyC': GameCommand.Computer,
  'KeyH': GameCommand.Hyperwarp,
  'KeyM': GameCommand.ManualTarget,
  'KeyP': GameCommand.Pause,
  'Escape': GameCommand.AbortMission,
  'KeyV': GameCommand.ToggleGraphics,
};

export class KeyboardInput {
  private keysDown = new Set<string>();
  private pendingCommand: GameCommand = GameCommand.None;
  /** Space was pressed since the last poll, so that short taps are not lost */
  private pendingTrigger = false;

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    this.keysDown.add(e.code);

    // Map to command (only on initial press)
    const cmd = KEY_MAP[e.code];
    if (cmd !== undefined) {
      if (!e.repeat) this.pendingCommand = cmd;
      e.preventDefault();
    }

    if (e.code === 'Space') {
      if (!e.repeat) this.pendingTrigger = true;
      e.preventDefault();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  /** Keys released while another window has the focus send no keyup event here */
  private onBlur = (): void => {
    this.keysDown.clear();
  };

  /** Poll keyboard state into InputState */
  poll(input: InputState): void {
    // Joystick from arrow keys or WASD
    input.joystickX = 0;
    input.joystickY = 0;

    if (this.keysDown.has('ArrowLeft') || this.keysDown.has('KeyJ')) input.joystickX = -1;
    if (this.keysDown.has('ArrowRight') || this.keysDown.has('KeyK')) input.joystickX = 1;
    if (this.keysDown.has('ArrowUp') || this.keysDown.has('KeyI')) input.joystickY = -1;
    if (this.keysDown.has('ArrowDown') || this.keysDown.has('KeyN')) input.joystickY = 1;

    // Trigger from space bar
    input.trigger = this.keysDown.has('Space') || this.pendingTrigger;
    this.pendingTrigger = false;

    // Command (consume pending)
    if (this.pendingCommand !== GameCommand.None) {
      input.command = this.pendingCommand;
      this.pendingCommand = GameCommand.None;
    }
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}
