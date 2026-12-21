/**
 * Help overlay in classic style. During a mission the keys stand at the top and bottom of
 * the space view, and only the picture right behind them is dimmed, so that the player can
 * go on fighting. The other screens show no game and get a solid
 * panel, which on the title screen teaches all keys.
 * The content comes from helpGroups().
 */

import { PANEL_Y_OFFSET, PF_WIDTH, PF_Y_OFFSET } from '../constants';
import { PFCOLORTAB } from '../data/ColorTables';
import { HelpLine, HelpScreen, helpGroups } from '../input/KeyBindings';
import { atariColorToRGB } from './AtariPalette';
import { drawRomTextAt } from './RomText';

const CHAR = 8;
const ROW = 9;
const COLUMNS = PF_WIDTH / CHAR;
const SPACE_LINES = PANEL_Y_OFFSET - PF_Y_OFFSET;
/** Lines between the text and the title or status bar */
const MARGIN = 2;

const HEADING_COLOR = atariColorToRGB(0x5E);          // Light pink, as PF3 of the title bar
const KEY_COLOR = atariColorToRGB(PFCOLORTAB[7]);     // Light orange, as title text
const ACTION_COLOR = atariColorToRGB(PFCOLORTAB[2]);  // Very light green, as bright stars
const SOLID_COLOR = atariColorToRGB(PFCOLORTAB[9]);   // As the title and status bars

/** Brightness that is left of the game behind the text: ships can still be seen, letters still read */
const BRIGHTNESS = 0.45;
/** The game is dimmed this many pixels around a text */
const PADDING = CHAR / 2; // Closes the gap between two words

/** Text on the grid of 20 columns, at a line below the title bar */
export interface HelpText {
  text: string;
  column: number;
  line: number;
  color: [number, number, number];
}

function entry({ keyLabel, action }: HelpLine, column: number, line: number, keyWidth = keyLabel.length): HelpText[] {
  return [
    { text: keyLabel, column, line, color: KEY_COLOR },
    { text: action, column: column + keyWidth + 1, line, color: ACTION_COLOR },
  ];
}

/** Fill rows of 20 columns with entries, whose line is still to be set */
function flow(lines: readonly HelpLine[]): HelpText[][] {
  const rows: HelpText[][] = [];
  let column = COLUMNS;
  for (const l of lines) {
    const width = l.keyLabel.length + 1 + l.action.length;
    if (column + width > COLUMNS) {
      rows.push([]);
      column = 0;
    }
    rows[rows.length - 1].push(...entry(l, column, 0));
    column += width + 1;
  }
  return rows;
}

/** Views and systems side by side at the top, everything else at the bottom */
function missionLayout(hasGamepad: boolean): HelpText[] {
  const texts: HelpText[] = [];
  const bottomRows: HelpText[][] = [];
  for (const { name, lines } of helpGroups('mission', hasGamepad)) {
    if (name === 'VIEWS' || name === 'SYSTEMS') {
      const column = name === 'VIEWS' ? 0 : COLUMNS / 2;
      texts.push({ text: name, column, line: MARGIN, color: HEADING_COLOR });
      lines.forEach((l, i) => texts.push(...entry(l, column, MARGIN + (i + 1) * ROW)));
    } else {
      bottomRows.push(...flow(lines));
    }
  }
  const top = SPACE_LINES - bottomRows.length * ROW - MARGIN;
  bottomRows.forEach((row, i) => texts.push(...row.map(t => ({ ...t, line: top + i * ROW }))));
  return texts;
}

/** All keys below each other, with full names and even gaps between the groups */
function titleLayout(hasGamepad: boolean): HelpText[] {
  const blocks = helpGroups('title', hasGamepad).map(({ name, lines }) => {
    const rows = flow(lines.map(l => ({ ...l, action: l.longAction ?? l.action })));
    // The first group needs no heading, and STICK D-PAD tells enough about the last
    if (name === 'START' || name === 'GAMEPAD') return rows;
    return [[{ text: name, column: 0, line: 0, color: HEADING_COLOR }], ...rows];
  });
  const height = blocks.flat().length * CHAR;
  const gap = Math.min(CHAR, Math.floor((SPACE_LINES - height) / (blocks.length + 1)));
  let line = Math.floor((SPACE_LINES - height - gap * (blocks.length - 1)) / 2);
  const texts: HelpText[] = [];
  for (const rows of blocks) {
    for (const row of rows) {
      texts.push(...row.map(t => ({ ...t, line })));
      line += CHAR;
    }
    line += gap;
  }
  return texts;
}

/** One entry per row, in the middle */
function endLayout(hasGamepad: boolean): HelpText[] {
  const lines = helpGroups('end', hasGamepad).flatMap(g => g.lines);
  const keyWidth = Math.max(...lines.map(l => l.keyLabel.length));
  const width = keyWidth + 1 + Math.max(...lines.map(l => l.action.length));
  const top = Math.floor(SPACE_LINES / 2) - lines.length * CHAR;
  return lines.flatMap((l, i) => entry(l, Math.floor((COLUMNS - width) / 2), top + i * 2 * CHAR, keyWidth));
}

/** Where the help writes what */
export function helpLayout(screen: HelpScreen, hasGamepad: boolean): HelpText[] {
  switch (screen) {
    case 'title': return titleLayout(hasGamepad);
    case 'mission': return missionLayout(hasGamepad);
    case 'end': return endLayout(hasGamepad);
  }
}

/** Draw the help over the space view of a finished picture */
export function renderHelp(imageData: ImageData, screen: HelpScreen, hasGamepad: boolean): void {
  const { data, width } = imageData;
  const texts = helpLayout(screen, hasGamepad);

  if (screen === 'mission') {
    dimBehind(texts, imageData);
  } else {
    for (let i = PF_Y_OFFSET * width * 4; i < PANEL_Y_OFFSET * width * 4; i += 4) data.set([...SOLID_COLOR, 255], i);
  }
  for (const { text, column, line, color } of texts) {
    drawRomTextAt(text, imageData, column * CHAR, PF_Y_OFFSET + line, color);
  }
}

/**
 * Dim the picture behind the texts, once where they overlap. Where it is transparent, modern
 * graphics show through, and get a shadow that dims them equally.
 */
function dimBehind(texts: readonly HelpText[], { data, width }: ImageData): void {
  const isDimmed = new Uint8Array(width * PANEL_Y_OFFSET);
  for (const { text, column, line } of texts) {
    const left = Math.max(0, column * CHAR - PADDING);
    const right = Math.min(width, (column + text.length) * CHAR + PADDING);
    const top = Math.max(PF_Y_OFFSET, PF_Y_OFFSET + line - PADDING);
    const bottom = Math.min(PANEL_Y_OFFSET, PF_Y_OFFSET + line + CHAR + PADDING);
    for (let row = top; row < bottom; row++) isDimmed.fill(1, row * width + left, row * width + right);
  }
  isDimmed.forEach((dim, i) => {
    if (!dim) return;
    if (data[i * 4 + 3] === 0) data.set([0, 0, 0, 255 * (1 - BRIGHTNESS)], i * 4);
    else for (let c = i * 4; c < i * 4 + 3; c++) data[c] *= BRIGHTNESS;
  });
}
