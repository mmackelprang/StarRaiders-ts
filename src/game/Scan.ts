/**
 * Where objects are in the Long-Range Scan, a view from above: ahead is up.
 *
 * Asm reference: lines 3572-3590, SCREENCOLUMN at line 9408 and SCREENROW at line 9480.
 * As in the other views, the middle is two rows higher than in the ROM.
 */

import { GameState } from '../core/GameState';
import { MAPTO80 } from '../data/MapTo80';
import { PF_CENTER_X, PF_CENTER_Y, PF_HEIGHT, POS_SIGN_POS } from '../constants';

/**
 * Pixel of an object, or null if it is beyond the edge.
 * @param isAhead Whether to show it ahead, which a damaged scan gets wrong
 */
export function scanPosition(
  state: GameState, i: number, isAhead = state.obj.zSign[i] === POS_SIGN_POS,
): { column: number; row: number } | null {
  const { xSign, xHi, zSign, zHi } = state.obj;
  // Negative coordinates are two's complement: ABS(hi) = hi ^ $FF (asm lines 3573-3585)
  const distance = (sign: number, hi: number) => MAPTO80[sign === POS_SIGN_POS ? hi : hi ^ 0xFF];
  const rows = distance(zSign[i], zHi[i]);
  const columns = distance(xSign[i], xHi[i]);
  const row = isAhead ? PF_CENTER_Y - rows - 1 : PF_CENTER_Y + rows;
  const column = xSign[i] === POS_SIGN_POS ? PF_CENTER_X + columns : PF_CENTER_X - columns - 1;
  return row < 0 || row >= PF_HEIGHT || columns >= PF_CENTER_X ? null : { column, row };
}
