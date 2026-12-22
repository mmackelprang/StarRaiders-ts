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
/** Contents of a sector from here on are starbases */
const STARBASE = 5;

type ChartState = Pick<GameState,
  'chartMap' | 'warpDepartureColumn' | 'warpDepartureRow' | 'warpArrivalColumn' | 'warpArrivalRow'>;
/** Keys that cover part of a sector row */
interface GridBlock {
  row: number;
  column: number;
  width: number;
  actions: readonly string[];
  /** A single key with its action below it */
  isNarrow: boolean;
}

/** What it costs to cover a sector, or to stand somewhere */
const COST = {
  starbase: 1000, // More than a block of Zylons
  zylons: 100,
  nextToMarker: 100,
  /** Where the target could be within half a second, to push the block away again: one row or two columns on */
  inTheWay: 40,
  sector: 2,
  /** In another row than the first block */
  apart: 1,
} as const;

/** The sector of a marker, and the row above if the dot touches it: its two lines begin one line above its position */
function markerPlaces(state: ChartState) {
  const place = (column: number, row: number) => ({ column: (column >> 3) + GRID_COLUMN, row: row >> 4, top: (row - 1) >> 4 });
  return [
    place(state.warpDepartureColumn, state.warpDepartureRow),
    place(state.warpArrivalColumn, state.warpArrivalRow),
  ];
}
type MarkerPlace = ReturnType<typeof markerPlaces>[number];

/** True if the row or column of a marker needs the place */
const isNeeded = (markers: readonly MarkerPlace[], row: number, column: number, width: number) =>
  markers.some(m => m.row === row || m.top === row || (m.column >= column && m.column < column + width));

/** Distance on a chart whose edges join: a marker that leaves on one side comes back on the other */
function aroundChart(a: number, b: number, size: number): number {
  const distance = Math.abs(a - b);
  return Math.min(distance, size - distance);
}

/** Bits for columns */
const span = (column: number, width: number) => ((1 << width) - 1) << column;

/**
 * The best place in the grid, or null if the markers leave none. Plain loops and one bit per column:
 * it tries some hundred places, and may run in the middle of play.
 */
function placeInGrid({ chartMap }: ChartState, markers: readonly MarkerPlace[], width: number, taken: readonly GridBlock[]): { row: number; column: number } | null {
  const [ship, target] = markers;
  const costs = new Array<number>(COLUMNS).fill(0); // Of covering each column in one row
  let best: { row: number; column: number } | null = null;
  let least = Infinity;
  for (let row = 0; row < GC_ROWS; row++) {
    if (isNeeded(markers, row, 0, 0)) continue;
    let blocked = span(ship.column, 1) | span(target.column, 1);
    let rowCost = aroundChart(row, target.row, GC_ROWS) <= 1 ? COST.inTheWay : 0;
    let isApart = false;
    for (const t of taken) {
      if (t.row !== row) isApart = true;
      else blocked |= span(t.column, t.width + 1) | span(Math.max(0, t.column - 1), 1); // With a gap on both sides
    }
    if (isApart) rowCost += COST.apart;
    for (let column = GRID_COLUMN; column < GRID_COLUMN + GC_COLUMNS; column++) {
      const content = chartMap[row * GC_COLUMNS + column - GRID_COLUMN];
      costs[column] = COST.sector + (content >= STARBASE ? COST.starbase : content > 0 ? COST.zylons : 0);
      const isNear = (m: MarkerPlace) => Math.abs(m.column - column) <= 1 && Math.abs(m.row - row) <= 1;
      if (isNear(ship) || isNear(target)) costs[column] += COST.nextToMarker;
    }
    for (let column = 0; column + width <= COLUMNS; column++) {
      if (blocked & span(column, width)) continue;
      let cost = rowCost;
      let apart: number = GC_COLUMNS;
      for (let c = column; c < column + width; c++) {
        cost += costs[c];
        if (costs[c] > 0) apart = Math.min(apart, aroundChart(c, target.column, GC_COLUMNS));
      }
      if (apart <= 2) cost += apart === 1 ? COST.inTheWay : COST.inTheWay / 2;
      if (cost < least) {
        least = cost;
        best = { row, column };
      }
    }
  }
  return best;
}

const byAction = (lines: readonly HelpLine[], actions: readonly string[]) =>
  actions.flatMap(action => lines.filter(l => l.action === action));

/** The texts around the grid, without and with a gamepad, and the keys for which their row is then too short */
const CHART_TEXTS = [false, true].map(hasGamepad => {
  const lines = chartHelp(hasGamepad);
  const around: HelpText[] = [];
  const homeless: string[] = [];
  for (const { line, actions } of CHART_ROWS) {
    let column = 0;
    for (const l of byAction(lines, actions)) {
      const end = column + l.keyLabel.length + 1 + l.action.length;
      if (end > COLUMNS) {
        homeless.push(l.action);
        continue;
      }
      around.push(...entry(l, column, line));
      column = Math.max(CHART_COLUMN, end + 1);
    }
  }
  return { lines, around, homeless };
});

/**
 * The help on the Galactic Chart. Remembers where the keys in the grid stand: they stay until a marker
 * needs their place, so that they do not jump about while the player aims.
 */
export class ChartHelp {
  private blocks: GridBlock[] = [];

  /** Look for the best places again when the help is shown next */
  forget(): void {
    this.blocks = [];
  }

  /** Where the help writes what */
  layout(state: ChartState, hasGamepad: boolean): HelpText[] {
    const { lines, around, homeless } = CHART_TEXTS[hasGamepad ? 1 : 0];
    this.makeWay(state, homeless);
    const texts = [...around];
    for (const { row, column, actions, isNarrow } of this.blocks) {
      const line = GRID_LINE + row * SECTOR_LINES;
      const block = byAction(lines, actions).flatMap((l, i) => entry(l, column, line + i * CHAR));
      if (isNarrow) Object.assign(block[1], { column, line: line + CHAR });
      texts.push(...block);
    }
    return texts;
  }

  /** Draw the help over the finished picture */
  render(imageData: ImageData, state: ChartState, hasGamepad: boolean): void {
    const { width } = imageData;
    const texts = this.layout(state, hasGamepad);
    const isDimmed = new Uint8Array(width * SCREEN_HEIGHT);
    for (const [top, bottom] of CHART_ROOM) isDimmed.fill(1, (PF_Y_OFFSET + top) * width, (PF_Y_OFFSET + bottom) * width);
    for (const { row, column, width: columns } of this.blocks) {
      const top = PF_Y_OFFSET + GRID_LINE + row * SECTOR_LINES;
      for (let y = top; y < top + SECTOR_LINES; y++) isDimmed.fill(1, y * width + column * CHAR, y * width + (column + columns) * CHAR);
    }
    dim(isDimmed, imageData);
    drawTexts(texts, imageData);
  }

  /** Find places for the keys that have none yet, and for those whose place a marker needs */
  private makeWay(state: ChartState, homeless: readonly string[]): void {
    const markers = markerPlaces(state);
    const leaving = this.blocks.filter(b => isNeeded(markers, b.row, b.column, b.width));
    if (leaving.length > 0) this.blocks = this.blocks.filter(b => !leaving.includes(b));
    for (const { actions, isNarrow } of leaving) this.place(state, actions, isNarrow);

    const hasPlace = (action: string) => this.blocks.some(b => b.actions.includes(action));
    for (const actions of GRID_BLOCKS) if (!hasPlace(actions[0])) this.place(state, actions);
    for (const action of homeless) if (!hasPlace(action)) this.place(state, [action], true);
    // The gamepad may have gone, and with it the need for a place in the grid
    const isAtHome = (action: string) => CHART_ROWS.some(r => r.actions.includes(action)) && !homeless.includes(action);
    if (this.blocks.some(b => isAtHome(b.actions[0]))) this.blocks = this.blocks.filter(b => !isAtHome(b.actions[0]));
  }

  /** Place keys below each other. Without room for that, each stands alone, with its action below it */
  private place(state: ChartState, actions: readonly string[], isNarrow = false): void {
    const width = Math.max(...byAction(CHART_TEXTS[0].lines, actions).map(({ keyLabel, action }) => (isNarrow
      ? Math.max(keyLabel.length, action.length)
      : keyLabel.length + 1 + action.length)));
    const place = placeInGrid(state, markerPlaces(state), width, this.blocks);
    if (place) this.blocks.push({ ...place, width, actions, isNarrow });
    else if (!isNarrow) for (const action of actions) this.place(state, [action], true);
  }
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
  drawTexts(texts, imageData);
}

function drawTexts(texts: readonly HelpText[], imageData: ImageData): void {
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
