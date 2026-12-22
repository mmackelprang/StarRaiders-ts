/**
 * What the player has chosen to see. Kept out of GameState, because it does not
 * affect the game.
 */

import { GraphicsMode, loadGraphicsMode, saveGraphicsMode } from './GraphicsMode';
import { HelpScreen } from '../input/KeyBindings';
import { GameCommand } from '../types';

export class DisplayOptions {
  isHelpOpen = false;
  /** Remembered between visits */
  graphics: GraphicsMode = loadGraphicsMode();
  /** The help lists the gamepad's controls only if there is one */
  hasGamepad = false;
  /** Counts how often the player switched the help or the graphics. A renderer is not told while the other one draws */
  switches = 0;

  private screen: HelpScreen = 'title';

  /**
   * Tell which screen is shown. The end screen and the title screen close the help, so
   * that it never covers them unasked; a mission starts with the help as it is.
   */
  showScreen(screen: HelpScreen): void {
    if (screen !== this.screen && screen !== 'mission') this.isHelpOpen = false;
    this.screen = screen;
  }

  /** Carry out the display commands among those of one frame. They work on every screen */
  handle(commands: readonly GameCommand[]): void {
    for (const command of commands) {
      if (command === GameCommand.ToggleHelp || command === GameCommand.ToggleGraphics) this.switches++;
      if (command === GameCommand.ToggleHelp) this.isHelpOpen = !this.isHelpOpen;
      if (command === GameCommand.ToggleGraphics) {
        this.graphics = this.graphics === 'classic' ? 'modern' : 'classic';
        saveGraphicsMode(this.graphics);
      }
    }
  }
}
