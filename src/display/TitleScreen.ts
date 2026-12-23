/** What the title screen shows, and how classic graphics draw it */

import { PFCOLORTAB } from '../data/ColorTables';
import { atariColorToRGB } from './AtariPalette';
import { GraphicsMode } from './GraphicsMode';
import { drawRomText, drawRomTextAt } from './RomText';
import { PF_WIDTH } from '../constants';

export const LEVEL_NAMES = ['NOVICE', 'PILOT', 'WARRIOR', 'COMMANDER'] as const;

export interface TitleScreen {
  /** Index in LEVEL_NAMES */
  level: number;
  /** 0 to 59, for the flashing of the level */
  step: number;
  graphics: GraphicsMode;
  /** God mode is on: GOD in the top right corner */
  godMode: boolean;
}

/** God mode's marker, in the top right corner of the title bar, in classic graphics */
export const GOD_MARKER = 'GOD';

/** First column of the classic marker, at the start of a title slot */
export const GOD_LEFT = PF_WIDTH - GOD_MARKER.length * 8;

export function drawGodMarker(imageData: ImageData): void {
  drawRomTextAt(GOD_MARKER, imageData, GOD_LEFT, 4, atariColorToRGB(PFCOLORTAB[5]));
}

/** Texts for every graphics mode */
export const TITLE_TEXTS = {
  name: 'STAR RAIDERS',
  level: 'MISSION LEVEL',
  graphics: 'GRAPHICS',
  start: 'PRESS SPACE TO START',
  help: '? OR F1 FOR HELP',
  credits: ['ORIGINAL: D.NEUBAUER', 'ATARI 1979'],
  port: ['TYPESCRIPT PORT', 'MARK MACKELPRANG'],
} as const;

/** Draw the title screen in classic style, over the whole picture */
export function renderTitleScreen(imageData: ImageData, { level, step, graphics, godMode }: TitleScreen): void {
  const data = imageData.data;
  const background = atariColorToRGB(PFCOLORTAB[9]);
  for (let i = 0; i < data.length; i += 4) data.set([...background, 255], i);

  const bright = atariColorToRGB(PFCOLORTAB[7]);
  const medium = atariColorToRGB(PFCOLORTAB[6]);
  const dim = atariColorToRGB(PFCOLORTAB[5]);

  drawRomText(TITLE_TEXTS.name, imageData, 32, bright, true);
  drawRomText(`${TITLE_TEXTS.level}:`, imageData, 72, dim);
  drawRomText(`< ${LEVEL_NAMES[level]} >`, imageData, 86, step < 30 ? bright : medium);
  drawRomText(`V ${TITLE_TEXTS.graphics}: ${graphics.toUpperCase()}`, imageData, 112, dim);
  drawRomText(TITLE_TEXTS.start, imageData, 126, medium);
  drawRomText(TITLE_TEXTS.help, imageData, 140, medium);
  drawRomText(TITLE_TEXTS.credits[0], imageData, 164, dim);
  drawRomText(TITLE_TEXTS.credits[1], imageData, 176, dim);
  drawRomText(TITLE_TEXTS.port[0], imageData, 194, dim);
  drawRomText(TITLE_TEXTS.port[1], imageData, 206, dim);
  if (godMode) drawGodMarker(imageData);
}
