/** What the title screen shows, and how classic graphics draw it */

import { PFCOLORTAB } from '../data/ColorTables';
import { atariColorToRGB } from './AtariPalette';
import { GraphicsMode } from './GraphicsMode';
import { drawRomText } from './RomText';

export const LEVEL_NAMES = ['NOVICE', 'PILOT', 'WARRIOR', 'COMMANDER'] as const;

export interface TitleScreen {
  /** Index in LEVEL_NAMES */
  level: number;
  /** 0 to 59, for the flashing of the level */
  step: number;
  graphics: GraphicsMode;
}

/** Texts for every graphics mode */
export const TITLE_TEXTS = {
  name: 'STAR RAIDERS',
  subtitle: 'TYPESCRIPT PORT',
  author: 'MARK MACKELPRANG',
  level: 'MISSION LEVEL',
  graphics: 'GRAPHICS',
  start: 'PRESS SPACE TO START',
  help: '? OR F1 FOR HELP',
  credits: ['ORIGINAL: D.NEUBAUER', 'ATARI 1979'],
} as const;

/** Draw the title screen in classic style, over the whole picture */
export function renderTitleScreen(imageData: ImageData, { level, step, graphics }: TitleScreen): void {
  const data = imageData.data;
  const background = atariColorToRGB(PFCOLORTAB[9]);
  for (let i = 0; i < data.length; i += 4) data.set([...background, 255], i);

  const bright = atariColorToRGB(PFCOLORTAB[7]);
  const medium = atariColorToRGB(PFCOLORTAB[6]);
  const dim = atariColorToRGB(PFCOLORTAB[5]);

  drawRomText(TITLE_TEXTS.name, imageData, 32, bright, true);
  drawRomText(TITLE_TEXTS.subtitle, imageData, 56, medium);
  drawRomText(TITLE_TEXTS.author, imageData, 68, medium);
  drawRomText(`${TITLE_TEXTS.level}:`, imageData, 88, dim);
  drawRomText(`< ${LEVEL_NAMES[level]} >`, imageData, 102, step < 30 ? bright : medium);
  drawRomText(`V ${TITLE_TEXTS.graphics}: ${graphics.toUpperCase()}`, imageData, 126, dim);
  drawRomText(TITLE_TEXTS.start, imageData, 140, medium);
  drawRomText(TITLE_TEXTS.help, imageData, 154, medium);
  drawRomText(TITLE_TEXTS.credits[0], imageData, 176, dim);
  drawRomText(TITLE_TEXTS.credits[1], imageData, 188, dim);
}
