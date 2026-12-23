/**
 * Keyboard input — turns keys into joystick directions, trigger and game commands,
 * as listed in KeyBindings.ts.
 */

import { InputState } from './InputState';
import { InputAction, KEY_BINDINGS, KeyBinding } from './KeyBindings';
import { GameCommand } from '../types';

const BINDING_OF_CODE = new Map<string, KeyBinding>(
  KEY_BINDINGS.flatMap(b => b.codes.map(code => [code, b] as const)));

export class KeyboardInput {
  private keysDown = new Set<string>();
  private pendingCommands: GameCommand[] = [];
  /** Space was pressed since the last poll, so that short taps are not lost */
  private pendingTrigger = false;
  private pendingStart = false;
  /** X presses in a row, for the god mode keyword xxxxx */
  private xPresses = 0;

  /** isGod says whether god mode is on, which gives B a command */
  constructor(private readonly isGod: () => boolean = () => false) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const isQuestionMark = e.key === '?'; // On another key in some countries
    // Browser shortcuts such as Ctrl+R are not for the game
    if (!isQuestionMark && (e.ctrlKey || e.altKey || e.metaKey)) return;

    const code = isQuestionMark ? 'Slash' : e.code;
    this.keysDown.add(e.code);
    const command = BINDING_OF_CODE.get(code)?.command;
    if (command !== undefined) e.preventDefault();
    if (e.repeat) return;
    this.xPresses = code === 'KeyX' ? this.xPresses + 1 : 0;

    if (command === 'fire') this.pendingTrigger = true;
    else if (command === 'start') this.pendingStart = true;
    else if (typeof command === 'number') this.pendingCommands.push(command);
    else if (code === 'KeyB' && this.isGod()) this.pendingCommands.push(GameCommand.ClearSector);
    else if (command === undefined && /^Key[A-Z]$/.test(code)) this.pendingCommands.push(GameCommand.Unknown);

    // X still says WHATS WRONG? as any unused key, the fifth one in a row also toggles god mode
    if (this.xPresses === 5) {
      this.pendingCommands.push(GameCommand.ToggleGod);
      this.xPresses = 0;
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
    input.joystickX = 0;
    input.joystickY = 0;
    if (this.isHeld('left')) input.joystickX = -1;
    if (this.isHeld('right')) input.joystickX = 1;
    if (this.isHeld('up')) input.joystickY = -1;
    if (this.isHeld('down')) input.joystickY = 1;

    input.trigger = this.isHeld('fire') || this.pendingTrigger;
    this.pendingTrigger = false;
    input.start = this.pendingStart;
    this.pendingStart = false;

    input.commands = this.pendingCommands;
    this.pendingCommands = [];
  }

  private isHeld(action: InputAction): boolean {
    return KEY_BINDINGS.some(b => b.command === action && b.codes.some(code => this.keysDown.has(code)));
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}
