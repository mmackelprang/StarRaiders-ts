/**
 * What the player has chosen to see. Kept out of GameState, because it does not
 * affect the game.
 */

import { GameCommand } from '../types';

export class DisplayOptions {
  isHelpOpen = false;
  /** The help lists the gamepad's controls only if there is one */
  hasGamepad = false;

  /** Carry out the display commands among those of one frame. They work on every screen */
  handle(commands: readonly GameCommand[]): void {
    for (const command of commands) {
      if (command === GameCommand.ToggleHelp) this.isHelpOpen = !this.isHelpOpen;
    }
  }
}
