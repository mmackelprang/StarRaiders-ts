/**
 * End screen — outcome, rank and class of a finished mission, over the star field.
 *
 * The ROM shows the same words one after another in the title line
 * (PHRASETAB offsets $23, $31, $3F and $76, asm lines 10820-10893).
 */

import { PFCOLORTAB } from '../data/ColorTables';
import { MissionEndReason, MissionResult } from '../types';
import { atariColorToRGB } from './AtariPalette';
import { drawRomText } from './RomText';

const OUTCOME_LINES: Record<MissionEndReason, readonly string[]> = {
  complete: ['MISSION COMPLETE'],
  aborted: ['MISSION ABORTED'],
  destroyed: ['SHIP DESTROYED', 'BY ZYLON FIRE'],
  energy: ['ZERO ENERGY'],
};

/** Text of the end screen, without the prompt */
export function endScreenLines(result: MissionResult): string[] {
  return [
    ...OUTCOME_LINES[result.reason],
    result.reason === 'destroyed' ? 'POSTHUMOUS RANK IS' : 'NEW RANK IS',
    result.rankName,
    `CLASS ${result.classNumber}`,
  ];
}

/**
 * Draw the end screen into the playfield area.
 *
 * @param canContinue Show the prompt, because the trigger is accepted now
 */
export function renderEndScreen(
  result: MissionResult, canContinue: boolean, imageData: ImageData, pfYOffset: number,
): void {
  const bright = atariColorToRGB(PFCOLORTAB[7]);
  const medium = atariColorToRGB(PFCOLORTAB[6]);

  const lines = endScreenLines(result);
  const outcomeCount = OUTCOME_LINES[result.reason].length;
  lines.forEach((text, i) => {
    // The rank and class lines keep their place, whether the outcome takes one line or two
    const line = i < outcomeCount ? 36 + i * 12 : 80 + (i - outcomeCount) * 16;
    drawRomText(text, imageData, pfYOffset + line, i < outcomeCount ? bright : medium);
  });
  if (canContinue) drawRomText('PRESS SPACE', imageData, pfYOffset + 148, bright);
}
