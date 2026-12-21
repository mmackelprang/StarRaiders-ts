/**
 * What every key and gamepad button does: the only source for the input classes and
 * for the help. How the help is drawn is up to each renderer.
 */

import { GameCommand } from '../types';

/** Controls that are held, or that work on the title screen */
export type InputAction = 'left' | 'right' | 'up' | 'down' | 'fire' | 'start';

export type HelpGroupName = 'FLIGHT' | 'VIEWS' | 'SYSTEMS' | 'GAME' | 'GAMEPAD';

/** Screens with different keys. A paused mission counts as a mission */
export type HelpScreen = 'title' | 'mission' | 'end';

export interface HelpLine {
  /** Name of the key. Bindings with the same line in a group share it */
  keyLabel: string;
  /** What it does, in as few letters as possible: the classic help has two columns of 10 */
  action: string;
}

interface Binding extends HelpLine {
  command: GameCommand | InputAction;
  group: HelpGroupName;
  /** False for a key that does nothing during a mission */
  inMission?: false;
  /** Help for the screens around a mission, where the key works too */
  elsewhere?: Partial<Record<'title' | 'end', HelpLine>>;
}

export interface KeyBinding extends Binding {
  /** KeyboardEvent.code values. 'Slash' also stands for any key that types a question mark */
  codes: readonly string[];
}

export interface GamepadBinding extends Binding {
  /** Button numbers of the standard gamepad */
  buttons: readonly number[];
}

const STEER = { keyLabel: 'ARROWS IJKN', action: 'STEER', group: 'FLIGHT' } as const;
const PICK_LEVEL = { title: { keyLabel: 'LEFT RIGHT J K', action: 'LEVEL' } };
const START: HelpLine = { keyLabel: 'SPACE ENTER', action: 'START' };
const HELP: HelpLine = { keyLabel: 'F1 ?', action: 'CLOSE' };

/** KEYTAB at asm line 10508, plus the port's own keys */
export const KEY_BINDINGS: readonly KeyBinding[] = [
  { codes: ['ArrowLeft', 'KeyJ'], command: 'left', ...STEER, elsewhere: PICK_LEVEL },
  { codes: ['ArrowRight', 'KeyK'], command: 'right', ...STEER, elsewhere: PICK_LEVEL },
  { codes: ['ArrowUp', 'KeyI'], command: 'up', ...STEER },
  { codes: ['ArrowDown', 'KeyN'], command: 'down', ...STEER },
  {
    codes: ['Space'], command: 'fire', keyLabel: 'SPACE', action: 'FIRE', group: 'FLIGHT',
    elsewhere: { title: START, end: { keyLabel: 'SPACE', action: 'CONTINUE' } },
  },
  ...Array.from({ length: 10 }, (_, speed): KeyBinding => ({
    codes: [`Digit${speed}`], command: GameCommand.Speed0 + speed,
    keyLabel: '0-9', action: 'SPEED', group: 'FLIGHT',
  })),

  { codes: ['KeyF'], command: GameCommand.FrontView, keyLabel: 'F', action: 'FRONT', group: 'VIEWS' },
  { codes: ['KeyA'], command: GameCommand.AftView, keyLabel: 'A', action: 'AFT', group: 'VIEWS' },
  { codes: ['KeyL'], command: GameCommand.LongRangeScanView, keyLabel: 'L', action: 'SCAN', group: 'VIEWS' },
  { codes: ['KeyG'], command: GameCommand.GalacticChartView, keyLabel: 'G', action: 'CHART', group: 'VIEWS' },

  { codes: ['KeyS'], command: GameCommand.Shields, keyLabel: 'S', action: 'SHIELDS', group: 'SYSTEMS' },
  { codes: ['KeyC'], command: GameCommand.Computer, keyLabel: 'C', action: 'COMPUTER', group: 'SYSTEMS' },
  { codes: ['KeyT'], command: GameCommand.Tracking, keyLabel: 'T', action: 'TRACKING', group: 'SYSTEMS' },
  { codes: ['KeyH'], command: GameCommand.Hyperwarp, keyLabel: 'H', action: 'WARP', group: 'SYSTEMS' },
  // Has no effect in the port yet
  { codes: ['KeyM'], command: GameCommand.ManualTarget, keyLabel: 'M', action: 'TARGET', group: 'SYSTEMS', inMission: false },

  { codes: ['Escape'], command: GameCommand.AbortMission, keyLabel: 'ESC', action: 'END MISSION', group: 'GAME' },
  { codes: ['KeyP'], command: GameCommand.Pause, keyLabel: 'P', action: 'PAUSE', group: 'GAME' },
  { codes: ['Enter'], command: 'start', ...START, group: 'GAME', inMission: false, elsewhere: { title: START } },
  {
    codes: ['F1', 'Slash'], command: GameCommand.ToggleHelp, ...HELP, group: 'GAME',
    elsewhere: { title: HELP, end: HELP },
  },
];

const PAD_STEER = { keyLabel: 'STICK D-PAD', action: 'STEER', group: 'GAMEPAD' } as const;
const PAD_LEVEL = { title: { keyLabel: 'STICK D-PAD', action: 'LEVEL' } };

/** The left stick steers as well */
export const GAMEPAD_BINDINGS: readonly GamepadBinding[] = [
  { buttons: [14], command: 'left', ...PAD_STEER, elsewhere: PAD_LEVEL },
  { buttons: [15], command: 'right', ...PAD_STEER, elsewhere: PAD_LEVEL },
  { buttons: [12], command: 'up', ...PAD_STEER },
  { buttons: [13], command: 'down', ...PAD_STEER },
  {
    buttons: [0, 1], command: 'fire', keyLabel: 'A B', action: 'FIRE', group: 'GAMEPAD',
    elsewhere: { title: { keyLabel: 'A B', action: 'START' }, end: { keyLabel: 'A B', action: 'CONTINUE' } },
  },
];

export interface HelpGroup {
  name: HelpGroupName;
  lines: HelpLine[];
}

/** The content of the help on a screen, for every renderer: only what works there */
export function helpGroups(screen: HelpScreen, hasGamepad: boolean): HelpGroup[] {
  const groups: HelpGroup[] = [];
  for (const binding of [...KEY_BINDINGS, ...(hasGamepad ? GAMEPAD_BINDINGS : [])]) {
    const shown = screen !== 'mission' ? binding.elsewhere?.[screen]
      : binding.inMission === false ? undefined : binding;
    if (!shown) continue;
    const { keyLabel, action } = shown;
    // Two keys of different groups may share a line on the title screen
    if (groups.some(g => g.lines.some(l => l.keyLabel === keyLabel && l.action === action))) continue;
    let group = groups.find(g => g.name === binding.group);
    if (!group) groups.push(group = { name: binding.group, lines: [] });
    group.lines.push({ keyLabel, action });
  }
  return groups;
}
