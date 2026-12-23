/**
 * Title bar and status bar: the same words, digits and colours as in classic graphics, in the
 * same places. On the bars that warn of low energy or failed shields, colours are lighter or darker, to be readable
 */

import { PANEL_HEIGHT, PANEL_Y_OFFSET, PF_WIDTH, PIXEL_ASPECT, TITLE_HEIGHT } from '../../constants';
import { GameState } from '../../core/GameState';
import { TITLE_PHRASES } from '../../data/PhraseTable';
import { readInstruments, twoDigits } from '../Instruments';
import { GOD_MARKER } from '../TitleScreen';
import { COLORS, css, mix, readable, RGB } from './Paint';
import { drawText, textWidth } from './Text';

const LABEL = { size: 4.9, weight: 500 } as const;
const VALUE = { size: 5.4, weight: 700, isReadout: true } as const;
/** Width of a letter with the space behind it, in columns */
const LABEL_WIDTH = 6;
/** Scan lines of the middle of both rows */
const ROWS = [PANEL_Y_OFFSET + 4, PANEL_Y_OFFSET + 11.4];

interface Readout { label: string; value: string; labelColor: RGB; valueColor: RGB }

/** One readout above another. Their digits end in the same column */
interface Group {
  /** First column and width of the characters in classic graphics. The group stands in their middle */
  left: number;
  width: number;
  /** Characters of the longest value */
  characters: number;
  readouts: Readout[];
}

export function fillBar(ctx: CanvasRenderingContext2D, top: number, height: number, color: RGB): void {
  ctx.fillStyle = css(color);
  ctx.fillRect(0, top, PF_WIDTH * PIXEL_ASPECT, height);
}

/** What the game says now. The word PAUSED stands in the middle of the picture instead, see Screens.ts */
export function drawTitleBar(ctx: CanvasRenderingContext2D, state: GameState, background: RGB): void {
  fillBar(ctx, 0, TITLE_HEIGHT, background);
  // In god mode the words leave room for its marker on both sides, so they stay in the middle
  const maxWidth = state.godMode ? PF_WIDTH - 2 * GOD_ROOM : PF_WIDTH - 8;
  drawText(ctx, TITLE_PHRASES[state.titlePhrase] ?? '', PF_WIDTH / 2, TITLE_HEIGHT / 2, {
    size: 7.6, color: readable(COLORS.orange, background), weight: 700, align: 'center', spacing: 0.06, maxWidth,
  });
  if (state.godMode) drawGodMarker(ctx, background);
}

/** Columns at the right end of the title bar that god mode's marker takes */
const GOD_ROOM = 18;

/** God mode's marker: GOD, small and dim, in the top right corner */
export function drawGodMarker(ctx: CanvasRenderingContext2D, background: RGB): void {
  const color = readable(mix(background, COLORS.mint, 0.7), background);
  drawText(ctx, GOD_MARKER, PF_WIDTH - 3, TITLE_HEIGHT / 2, { size: 4.4, color, weight: 700, align: 'right', spacing: 0.1 });
}

export function drawStatusBar(ctx: CanvasRenderingContext2D, state: GameState, background: RGB): void {
  fillBar(ctx, PANEL_Y_OFFSET, PANEL_HEIGHT, background);
  for (const { left, width, characters, readouts } of groups(state)) {
    const valueWidth = textWidth(ctx, '0'.repeat(characters), { ...VALUE, color: COLORS.mint });
    const start = left + (width - LABEL_WIDTH - valueWidth) / 2;
    readouts.forEach(({ label, value, labelColor, valueColor }, row) => {
      drawText(ctx, label, start, ROWS[row], { ...LABEL, color: readable(labelColor, background) });
      drawText(ctx, value, start + LABEL_WIDTH + valueWidth, ROWS[row], { ...VALUE, color: readable(valueColor, background), align: 'right' });
    });
  }
}

function groups(state: GameState): Group[] {
  const { theta, phi, range, target } = readInstruments(state);
  const { mint, pink, orange } = COLORS;
  const bcd = (byte: number) => byte.toString(16).padStart(2, '0');
  const readout = (label: string, value: string, labelColor: RGB, valueColor = labelColor): Readout =>
    ({ label, value, labelColor, valueColor });
  return [
    { left: 0, width: 40, characters: 3, readouts: [
      readout('V', twoDigits(state.velocityLo), mint), readout('θ', theta, mint),
    ] },
    { left: 40, width: 40, characters: 3, readouts: [
      readout('K', String(Math.min(state.killCount, 99)).padStart(2, '0'), pink), readout('φ', phi, pink, mint),
    ] },
    { left: 80, width: 48, characters: 4, readouts: [
      readout('E', bcd(state.energyHi) + bcd(state.energyLo), orange), readout('R', range, orange, mint),
    ] },
    // C while the tracking computer is on, as in classic graphics
    { left: 128, width: 32, characters: 1, readouts: [readout(state.isTrackCompOn ? 'C' : 'T', target, mint)] },
  ];
}
