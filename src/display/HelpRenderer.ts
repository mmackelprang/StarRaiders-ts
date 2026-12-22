/**
 * Help overlay in classic style. During a mission the keys stand at the top and bottom of
 * the space view, and only the picture right behind them is dimmed, so that the player can
 * go on fighting. The other screens show no game and get a solid
 * panel, which on the title screen teaches all keys.
 * On the Galactic Chart the keys stand around the grid, and the few without room there step
 * aside for the two markers, so that the player can plan a warp.
 * The content comes from helpGroups() and chartHelp().
 */

import { GC_COLUMNS, GC_ROWS, PANEL_Y_OFFSET, PF_WIDTH, PF_Y_OFFSET, SCREEN_HEIGHT } from '../constants';
import { GameState } from '../core/GameState';
import { PFCOLORTAB } from '../data/ColorTables';
import { chartHelp, HelpLine, HelpScreen, helpGroups } from '../input/KeyBindings';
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

/** Room around the grid and the values of the Galactic Chart: lines from and to */
const CHART_ROOM = [[0, 14], [144, 160], [184, 208]] as const;
/** What stands there, by action */
const CHART_ROWS: readonly { line: number; actions: readonly string[] }[] = [
  { line: 3, actions: ['AIM'] },
  { line: 144, actions: ['TRACKING', 'SHIELDS'] },
  { line: 152, actions: ['COMPUTER', 'SPEED'] },
  { line: 184, actions: ['FIRE', 'AFT'] },
  { line: 192, actions: ['GRAPHICS', 'TARGET'] },
  { line: 200, actions: ['CLOSE', 'FRONT'] },
];
/** The rest finds no room around the grid. Two keys together take the height of a sector */
const GRID_BLOCKS = [['WARP', 'SCAN'], ['PAUSE', 'END']] as const;
/** Second column of the rows, if the first entry leaves it free */
const CHART_COLUMN = 11;
/** The first sector is at this column and line. A sector is one character wide and two tall */
const GRID_COLUMN = 2;
const GRID_LINE = 16;
const SECTOR_LINES = 2 * CHAR;

type ChartState = Pick<GameState,
  'chartMap' | 'warpDepartureColumn' | 'warpDepartureRow' | 'warpArrivalColumn' | 'warpArrivalRow'>;
/** Texts that cover part of a sector row */
interface GridBlock { row: number; column: number; width: number; texts: HelpText[] }

/** The best place in the grid: not in the row or column of a marker, and rather over empty sectors. Null if there is none */
function placeInGrid(state: ChartState, width: number, taken: readonly GridBlock[]): { row: number; column: number } | null {
  const markers = [
    [state.warpDepartureColumn, state.warpDepartureRow],
    [state.warpArrivalColumn, state.warpArrivalRow],
  ].map(([column, row]) => ({ column: column >> 3, row: row >> 4, nextRow: (row + 1) >> 4 })); // A dot may touch two rows
  let best: { row: number; column: number } | null = null;
  let least = Infinity;
  for (let row = 0; row < GC_ROWS; row++) {
    if (markers.some(m => m.row === row || m.nextRow === row)) continue;
    for (let column = 0; column + width <= COLUMNS; column++) {
      const sectors = Array.from({ length: width }, (_, i) => column + i - GRID_COLUMN).filter(c => c >= 0 && c < GC_COLUMNS);
      if (sectors.some(c => markers.some(m => m.column === c))) continue;
      if (taken.some(t => t.row === row && column <= t.column + t.width && t.column <= column + width)) continue;
      const isNear = (c: number) => markers.some(m => Math.abs(m.column - c) <= 1 && Math.abs(m.row - row) <= 1);
      const hidden = sectors.filter(c => state.chartMap[row * GC_COLUMNS + c] !== 0 || isNear(c)).length;
      const isApart = taken.some(t => t.row !== row);
      const cost = hidden * 100 + sectors.length * 2 + (isApart ? 1 : 0);
      if (cost < least) [best, least] = [{ row, column }, cost];
    }
  }
  return best;
}

/** The keys that stand in the grid */
function gridBlocks(state: ChartState, lines: readonly HelpLine[]): GridBlock[] {
  const blocks: GridBlock[] = [];
  /** Place entries below each other. Without room for that, each stands alone, with its key above the action */
  const add = (entries: readonly HelpLine[], isNarrow = false): void => {
    const width = Math.max(...entries.map(l => (isNarrow
      ? Math.max(l.keyLabel.length, l.action.length)
      : l.keyLabel.length + 1 + l.action.length)));
    const place = placeInGrid(state, width, blocks);
    if (!place) {
      if (!isNarrow) entries.forEach(l => add([l], true));
      return;
    }
    const { row, column } = place;
    const line = GRID_LINE + row * SECTOR_LINES;
    const texts = entries.flatMap((l, i) => entry(l, column, line + i * CHAR));
    if (isNarrow) Object.assign(texts[1], { column, line: line + CHAR });
    blocks.push({ row, column, width, texts });
  };
  for (const actions of GRID_BLOCKS) add(byAction(lines, actions));
  return blocks;
}

const byAction = (lines: readonly HelpLine[], actions: readonly string[]) =>
  actions.flatMap(action => lines.filter(l => l.action === action));

/** Where the help writes what on the Galactic Chart */
export function chartLayout(state: ChartState, hasGamepad: boolean): HelpText[] {
  const lines = chartHelp(hasGamepad);
  const texts: HelpText[] = [];
  for (const { line, actions } of CHART_ROWS) {
    let column = 0;
    for (const l of byAction(lines, actions)) {
      texts.push(...entry(l, column, line));
      column = Math.max(CHART_COLUMN, column + l.keyLabel.length + l.action.length + 2);
    }
  }
  return [...texts, ...gridBlocks(state, lines).flatMap(b => b.texts)];
}

/** Where the help writes what on the other screens */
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

/** Draw the help over the finished picture of the Galactic Chart */
export function renderChartHelp(imageData: ImageData, state: ChartState, hasGamepad: boolean): void {
  const { width } = imageData;
  const texts = chartLayout(state, hasGamepad);
  const isDimmed = new Uint8Array(width * SCREEN_HEIGHT);
  for (const [top, bottom] of CHART_ROOM) isDimmed.fill(1, (PF_Y_OFFSET + top) * width, (PF_Y_OFFSET + bottom) * width);
  for (const { row, column, width: columns } of gridBlocks(state, chartHelp(hasGamepad))) {
    const top = PF_Y_OFFSET + GRID_LINE + row * SECTOR_LINES;
    for (let y = top; y < top + SECTOR_LINES; y++) isDimmed.fill(1, y * width + column * CHAR, y * width + (column + columns) * CHAR);
  }
  dim(isDimmed, imageData);
  for (const { text, column, line, color } of texts) {
    drawRomTextAt(text, imageData, column * CHAR, PF_Y_OFFSET + line, color);
  }
}

/** Dim the picture behind the texts, once where they overlap */
function dimBehind(texts: readonly HelpText[], imageData: ImageData): void {
  const { width } = imageData;
  const isDimmed = new Uint8Array(width * PANEL_Y_OFFSET);
  for (const { text, column, line } of texts) {
    const left = Math.max(0, column * CHAR - PADDING);
    const right = Math.min(width, (column + text.length) * CHAR + PADDING);
    const top = Math.max(PF_Y_OFFSET, PF_Y_OFFSET + line - PADDING);
    const bottom = Math.min(PANEL_Y_OFFSET, PF_Y_OFFSET + line + CHAR + PADDING);
    for (let row = top; row < bottom; row++) isDimmed.fill(1, row * width + left, row * width + right);
  }
  dim(isDimmed, imageData);
}

function dim(isDimmed: Uint8Array, { data }: ImageData): void {
  isDimmed.forEach((dimmed, i) => {
    if (dimmed) for (let c = i * 4; c < i * 4 + 3; c++) data[c] *= BRIGHTNESS;
  });
}
