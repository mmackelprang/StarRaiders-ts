/**
 * What every key and gamepad button does: the only source for the input classes and
 * for the help. How the help is drawn is up to each renderer.
 */

import { GameCommand } from '../types';

/** Controls that are held, or that work on the title screen */
export type InputAction = 'left' | 'right' | 'up' | 'down' | 'fire' | 'start';

export type HelpGroupName = 'FLIGHT' | 'VIEWS' | 'SYSTEMS' | 'GAME' | 'GAMEPAD';

interface Binding {
  command: GameCommand | InputAction;
  /** Name of the key in the help. Bindings with the same label and action share a line */
  keyLabel: string;
  /** What it does, in the words of the help */
  action: string;
  group: HelpGroupName;
}

export interface KeyBinding extends Binding {
  /** KeyboardEvent.code values. 'Slash' also stands for any key that types a question mark */
  codes: readonly string[];
  /** False for a key of the original that has no effect in the port yet */
  isListed?: false;
}

export interface GamepadBinding extends Binding {
  /** Button numbers of the standard gamepad */
  buttons: readonly number[];
}

const STEER = { keyLabel: 'ARROWS IJKN', action: 'STEER', group: 'FLIGHT' } as const;

/** KEYTAB at asm line 10508, plus the port's own keys */
export const KEY_BINDINGS: readonly KeyBinding[] = [
  { codes: ['ArrowLeft', 'KeyJ'], command: 'left', ...STEER },
  { codes: ['ArrowRight', 'KeyK'], command: 'right', ...STEER },
  { codes: ['ArrowUp', 'KeyI'], command: 'up', ...STEER },
  { codes: ['ArrowDown', 'KeyN'], command: 'down', ...STEER },
  { codes: ['Space'], command: 'fire', keyLabel: 'SPACE', action: 'FIRE', group: 'FLIGHT' },
  ...Array.from({ length: 10 }, (_, speed): KeyBinding => ({
    codes: [`Digit${speed}`], command: GameCommand.Speed0 + speed,
    keyLabel: '0-9', action: 'SPEED', group: 'FLIGHT',
  })),

  { codes: ['KeyF'], command: GameCommand.FrontView, keyLabel: 'F', action: 'FRONT VIEW', group: 'VIEWS' },
  { codes: ['KeyA'], command: GameCommand.AftView, keyLabel: 'A', action: 'AFT VIEW', group: 'VIEWS' },
  { codes: ['KeyL'], command: GameCommand.LongRangeScanView, keyLabel: 'L', action: 'LONG RANGE SCAN', group: 'VIEWS' },
  { codes: ['KeyG'], command: GameCommand.GalacticChartView, keyLabel: 'G', action: 'GALACTIC CHART', group: 'VIEWS' },

  { codes: ['KeyS'], command: GameCommand.Shields, keyLabel: 'S', action: 'SHIELDS', group: 'SYSTEMS' },
  { codes: ['KeyC'], command: GameCommand.Computer, keyLabel: 'C', action: 'ATTACK COMPUTER', group: 'SYSTEMS' },
  { codes: ['KeyT'], command: GameCommand.Tracking, keyLabel: 'T', action: 'TRACKING COMPUTER', group: 'SYSTEMS' },
  { codes: ['KeyH'], command: GameCommand.Hyperwarp, keyLabel: 'H', action: 'HYPERWARP', group: 'SYSTEMS' },
  { codes: ['KeyM'], command: GameCommand.ManualTarget, keyLabel: 'M', action: 'SWITCH TARGET', group: 'SYSTEMS', isListed: false },

  { codes: ['Enter'], command: 'start', keyLabel: 'ENTER', action: 'START MISSION', group: 'GAME' },
  { codes: ['Escape'], command: GameCommand.AbortMission, keyLabel: 'ESC', action: 'END MISSION', group: 'GAME' },
  { codes: ['KeyP'], command: GameCommand.Pause, keyLabel: 'P', action: 'PAUSE', group: 'GAME' },
  { codes: ['F1', 'Slash'], command: GameCommand.ToggleHelp, keyLabel: 'F1 ?', action: 'CLOSE HELP', group: 'GAME' },
];

const PAD_STEER = { keyLabel: 'STICK D-PAD', action: 'STEER', group: 'GAMEPAD' } as const;

/** The left stick steers as well */
export const GAMEPAD_BINDINGS: readonly GamepadBinding[] = [
  { buttons: [14], command: 'left', ...PAD_STEER },
  { buttons: [15], command: 'right', ...PAD_STEER },
  { buttons: [12], command: 'up', ...PAD_STEER },
  { buttons: [13], command: 'down', ...PAD_STEER },
  { buttons: [0, 1], command: 'fire', keyLabel: 'A B', action: 'FIRE', group: 'GAMEPAD' },
];

export interface HelpGroup {
  name: HelpGroupName;
  lines: { keyLabel: string; action: string }[];
}

/** The content of the help, for every renderer */
export const HELP_GROUPS: readonly HelpGroup[] = (() => {
  const groups: HelpGroup[] = [];
  for (const { group, keyLabel, action } of
    [...KEY_BINDINGS.filter(b => b.isListed !== false), ...GAMEPAD_BINDINGS]) {
    let entry = groups.find(g => g.name === group);
    if (!entry) groups.push(entry = { name: group, lines: [] });
    if (!entry.lines.some(l => l.keyLabel === keyLabel && l.action === action)) {
      entry.lines.push({ keyLabel, action });
    }
  }
  return groups;
})();
