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
  /** The full name, for a help with more room */
  longAction?: string;
}

interface Binding extends HelpLine {
  command: GameCommand | InputAction;
  group: HelpGroupName;
  /** False for a key that does nothing during a mission */
  inMission?: false;
  /** Help for the screens around a mission, where the key works too */
  elsewhere?: Partial<Record<'title' | 'end', HelpLine>>;
  /** Other words for the help on the Galactic Chart, which has less room. False if the key is of no use there */
  onChart?: Partial<HelpLine> | false;
}

export interface KeyBinding extends Binding {
  /** KeyboardEvent.code values. 'Slash' also stands for any key that types a question mark */
  codes: readonly string[];
}

export interface GamepadBinding extends Binding {
  /** Button numbers of the standard gamepad */
  buttons: readonly number[];
}

const STEER = { keyLabel: 'ARROWS IJKN', action: 'STEER', group: 'FLIGHT', onChart: { action: 'AIM' } } as const;
const PICK_LEVEL = { title: { keyLabel: 'LEFT RIGHT J K', action: 'LEVEL' } };
const START: HelpLine = { keyLabel: 'SPACE ENTER', action: 'START' };
const HELP: HelpLine = { keyLabel: 'F1 ?', action: 'CLOSE' };
const GRAPHICS: HelpLine = { keyLabel: 'V', action: 'GRAPHICS' };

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

  { codes: ['KeyF'], command: GameCommand.FrontView, keyLabel: 'F', action: 'FRONT', longAction: 'FRONT VIEW', group: 'VIEWS' },
  { codes: ['KeyA'], command: GameCommand.AftView, keyLabel: 'A', action: 'AFT', longAction: 'AFT VIEW', group: 'VIEWS' },
  { codes: ['KeyL'], command: GameCommand.LongRangeScanView, keyLabel: 'L', action: 'SCAN', longAction: 'LONG RANGE SCAN', group: 'VIEWS' },
  { codes: ['KeyG'], command: GameCommand.GalacticChartView, keyLabel: 'G', action: 'CHART', longAction: 'GALACTIC CHART', group: 'VIEWS', onChart: false },

  { codes: ['KeyS'], command: GameCommand.Shields, keyLabel: 'S', action: 'SHIELDS', group: 'SYSTEMS' },
  { codes: ['KeyC'], command: GameCommand.Computer, keyLabel: 'C', action: 'COMPUTER', longAction: 'ATTACK COMPUTER', group: 'SYSTEMS' },
  { codes: ['KeyT'], command: GameCommand.Tracking, keyLabel: 'T', action: 'TRACKING', longAction: 'VIEW TRACKS TARGET', group: 'SYSTEMS' },
  { codes: ['KeyH'], command: GameCommand.Hyperwarp, keyLabel: 'H', action: 'WARP', longAction: 'HYPERWARP', group: 'SYSTEMS' },
  { codes: ['KeyM'], command: GameCommand.ManualTarget, keyLabel: 'M', action: 'TARGET', longAction: 'NEXT TARGET', group: 'SYSTEMS' },

  { codes: ['Escape'], command: GameCommand.AbortMission, keyLabel: 'ESC', action: 'END MISSION', group: 'GAME', onChart: { action: 'END' } },
  { codes: ['KeyP'], command: GameCommand.Pause, keyLabel: 'P', action: 'PAUSE', group: 'GAME' },
  { codes: ['Enter'], command: 'start', ...START, group: 'GAME', inMission: false, elsewhere: { title: START } },
  {
    codes: ['KeyV'], command: GameCommand.ToggleGraphics, ...GRAPHICS, group: 'GAME',
    elsewhere: { title: GRAPHICS, end: GRAPHICS },
  },
  {
    codes: ['F1', 'Slash'], command: GameCommand.ToggleHelp, ...HELP, group: 'GAME',
    elsewhere: { title: HELP, end: HELP },
  },
];

const PAD_STEER = { keyLabel: 'STICK D-PAD', action: 'STEER', group: 'GAMEPAD', onChart: { keyLabel: 'PAD', action: 'AIM' } } as const;
const PAD_LEVEL = { title: { keyLabel: 'STICK D-PAD', action: 'LEVEL' } };

/** The left stick steers as well */
export const GAMEPAD_BINDINGS: readonly GamepadBinding[] = [
  { buttons: [14], command: 'left', ...PAD_STEER, elsewhere: PAD_LEVEL },
  { buttons: [15], command: 'right', ...PAD_STEER, elsewhere: PAD_LEVEL },
  { buttons: [12], command: 'up', ...PAD_STEER },
  { buttons: [13], command: 'down', ...PAD_STEER },
  {
    buttons: [0, 1], command: 'fire', keyLabel: 'PAD A B', action: 'FIRE', group: 'GAMEPAD', // Not the A key
    elsewhere: { title: { keyLabel: 'A B', action: 'START' }, end: { keyLabel: 'PAD A B', action: 'CONTINUE' } },
  },
];

export interface HelpGroup {
  /** START holds the keys of the title screen itself */
  name: HelpGroupName | 'START';
  lines: HelpLine[];
}

const ALL_BINDINGS: readonly Binding[] = [...KEY_BINDINGS, ...GAMEPAD_BINDINGS];

/** Collect lines into groups, each line once */
function addLine(groups: HelpGroup[], name: HelpGroup['name'], { keyLabel, action, longAction }: HelpLine): void {
  if (groups.some(g => g.lines.some(l => l.keyLabel === keyLabel && l.action === action))) return;
  let group = groups.find(g => g.name === name);
  if (!group) groups.push(group = { name, lines: [] });
  group.lines.push({ keyLabel, action, ...(longAction && { longAction }) });
}

/**
 * The content of the help on a screen, for every renderer. The end screen and a mission
 * show only what works there; the title screen also teaches the keys of a mission.
 */
export function helpGroups(screen: HelpScreen, hasGamepad: boolean): HelpGroup[] {
  const groups: HelpGroup[] = [];
  const bindings = ALL_BINDINGS.filter(b => hasGamepad || b.group !== 'GAMEPAD');
  const isHelpKey = (b: Binding) => b.command === GameCommand.ToggleHelp;

  if (screen === 'title') {
    for (const b of [...bindings.filter(b => !isHelpKey(b)), ...bindings.filter(isHelpKey)]) {
      if (b.elsewhere?.title) addLine(groups, 'START', b.elsewhere.title);
    }
  }
  for (const b of bindings) {
    if (screen === 'end') {
      if (b.elsewhere?.end) addLine(groups, b.group, b.elsewhere.end);
    } else if (b.inMission !== false) {
      addLine(groups, b.group, b);
    }
  }
  return groups;
}

/**
 * The help on the Galactic Chart, where room is scarce: keys and buttons that do the same share
 * a line. Without G, which would only show the chart again.
 */
export function chartHelp(hasGamepad: boolean): HelpLine[] {
  const lines: HelpLine[] = [];
  for (const b of ALL_BINDINGS) {
    if (b.inMission === false || b.onChart === false || (b.group === 'GAMEPAD' && !hasGamepad)) continue;
    const { keyLabel, action } = { ...b, ...b.onChart };
    const line = lines.find(l => l.action === action);
    if (!line) lines.push({ keyLabel, action });
    else if (!line.keyLabel.endsWith(keyLabel)) line.keyLabel += ` ${keyLabel}`;
  }
  return lines;
}
