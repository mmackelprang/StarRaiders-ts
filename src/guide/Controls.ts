/**
 * The controls table of the player guide (guide.html). Like the in-game help it is made
 * from KeyBindings, so the guide never names a wrong key; only the words are its own.
 */

import { helpGroups, HelpGroup, HelpLine } from '../input/KeyBindings';

export interface ControlRow {
  /** Key caps, in the order of the key list */
  keys: string[];
  description: string;
}

export interface ControlSection {
  title: string;
  rows: ControlRow[];
}

const SECTION_TITLES: Record<HelpGroup['name'], string> = {
  START: 'Getting started',
  FLIGHT: 'Flying',
  VIEWS: 'Views',
  SYSTEMS: 'Ship systems',
  GAME: 'Game',
  GAMEPAD: 'Gamepad',
};

/** Plain words for each action of the help. A test fails when the key list gets an action not here */
export const DESCRIPTIONS: Record<string, string> = {
  LEVEL: 'Pick the mission level on the title screen. Novice is the easiest',
  START: 'Start the mission',
  GRAPHICS: 'Switch between classic and modern graphics. The game remembers your choice',
  CLOSE: 'Show or hide the list of keys, at any time',
  STEER: 'Steer the ship, like the joystick of the original',
  FIRE: 'Fire photon torpedoes, at most two at a time',
  SPEED: 'Set the speed: 0 stops, 9 is the fastest',
  FRONT: 'Front view, for fighting',
  AFT: 'Aft view: look behind you',
  SCAN: 'Long-range scan: the space around you, seen from above',
  CHART: 'Galactic chart: the map of the whole galaxy',
  SHIELDS: 'Shields on or off. Keep them on when Zylons are near',
  COMPUTER: 'Attack computer on or off: crosshairs and a box that shows where the target is',
  TRACKING: 'Tracking on or off: with the attack computer on, the view turns to follow the target',
  WARP: 'Hyperwarp to the sector picked on the galactic chart',
  TARGET: 'Track the other Zylon ship',
  'END MISSION': 'End the mission',
  PAUSE: 'Pause, and go on again',
};

const CAPS: Record<string, string[]> = {
  ARROWS: ['Arrow keys'],
  IJKN: ['I', 'J', 'K', 'N'],
  LEFT: ['←'],
  RIGHT: ['→'],
  SPACE: ['Space'],
  ENTER: ['Enter'],
  ESC: ['Esc'],
  '0-9': ['0–9'],
  STICK: ['Left stick'],
  'D-PAD': ['D-pad'],
  PAD: [], // Marks a gamepad button in the classic help; the guide's section says so
};

/** The key caps of a help label such as 'ARROWS IJKN' */
export function keyCaps(label: string): string[] {
  return label.split(' ').flatMap(word => CAPS[word] ?? [word]);
}

function sentence(text: string): string {
  return text.charAt(0) + text.slice(1).toLowerCase();
}

const sameLine = (a: HelpLine, b: HelpLine) => a.keyLabel === b.keyLabel && a.action === b.action;

/**
 * The controls of the guide, in the groups of the help on the title screen, which teaches all
 * keys. The gamepad's buttons for the title screen join the gamepad's own section
 */
export function controlSections(): ControlSection[] {
  const keyboard = helpGroups('title', false);
  const all = helpGroups('title', true);
  const keyboardStart = keyboard.find(g => g.name === 'START')?.lines ?? [];
  const padStart = (all.find(g => g.name === 'START')?.lines ?? []).filter(l => !keyboardStart.some(k => sameLine(k, l)));
  const pad = all.find(g => g.name === 'GAMEPAD')?.lines ?? [];
  const groups: HelpGroup[] = [...keyboard, { name: 'GAMEPAD', lines: [...padStart, ...pad] }];
  return groups.map(group => ({
    title: SECTION_TITLES[group.name],
    rows: group.lines.map(line => ({
      keys: keyCaps(line.keyLabel),
      description: DESCRIPTIONS[line.action] ?? sentence(line.longAction ?? line.action),
    })),
  }));
}
