/**
 * Help overlay in classic style: the keys in the ROM font over the space view, which
 * stays visible behind them. The content comes from HELP_GROUPS.
 */

import { PANEL_Y_OFFSET, PF_WIDTH, PF_Y_OFFSET } from '../constants';
import { PFCOLORTAB } from '../data/ColorTables';
import { HELP_GROUPS } from '../input/KeyBindings';
import { atariColorToRGB } from './AtariPalette';
import { drawRomTextAt } from './RomText';

const CHAR = 8;
/** Extra space above each group but the first, in lines */
const GROUP_GAP = 3;
/** The panel makes the game darker, down to this brightness at most, so that letters stand out */
const MAX_BRIGHTNESS = 110;
/** Added to the darkened game, so that the panel can be seen over black space */
const TINT = [0, 6, 22];

const HEADING_COLOR = atariColorToRGB(0x5E);          // Light pink, as PF3 of the title bar
const KEY_COLOR = atariColorToRGB(PFCOLORTAB[7]);     // Light orange, as title text
const ACTION_COLOR = atariColorToRGB(PFCOLORTAB[2]);  // Very light green, as bright stars

export interface HelpRow {
  text: string;
  /** Characters at the start of the text that name the key, 0 for a heading */
  keyLength: number;
}

/** The help as lines of text, with the actions of a group below each other */
export function helpRows(): HelpRow[] {
  return HELP_GROUPS.flatMap(({ name, lines }) => {
    const width = Math.max(...lines.map(l => l.keyLabel.length));
    return [
      { text: name, keyLength: 0 },
      ...lines.map(l => ({ text: `${l.keyLabel.padEnd(width)} ${l.action}`, keyLength: width })),
    ];
  });
}

/** Lines of the picture that the text takes */
export const HELP_HEIGHT = helpRows().length * CHAR + (HELP_GROUPS.length - 1) * GROUP_GAP;

/** Darken a colour value: dim objects keep most of their brightness, bright ones are held back */
const DIMMED = Uint8Array.from({ length: 256 }, (_, v) =>
  Math.round(MAX_BRIGHTNESS * (1 - Math.exp(-v / MAX_BRIGHTNESS))));

/** Draw the help over the space view of a finished picture */
export function renderHelp(imageData: ImageData): void {
  const { data, width } = imageData;
  for (let i = PF_Y_OFFSET * width * 4; i < PANEL_Y_OFFSET * width * 4; i += 4) {
    for (let c = 0; c < 3; c++) data[i + c] = DIMMED[data[i + c]] + TINT[c];
  }

  const rows = helpRows();
  const left = Math.floor((PF_WIDTH - Math.max(...rows.map(r => r.text.length)) * CHAR) / 2);
  let line = PF_Y_OFFSET + Math.floor((PANEL_Y_OFFSET - PF_Y_OFFSET - HELP_HEIGHT) / 2);
  rows.forEach(({ text, keyLength }, i) => {
    if (keyLength === 0) {
      if (i > 0) line += GROUP_GAP;
      drawRomTextAt(text, imageData, left, line, HEADING_COLOR);
    } else {
      drawRomTextAt(text.slice(0, keyLength), imageData, left, line, KEY_COLOR);
      drawRomTextAt(text.slice(keyLength), imageData, left + keyLength * CHAR, line, ACTION_COLOR);
    }
    line += CHAR;
  });
}
