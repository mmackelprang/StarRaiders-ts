/**
 * Our torpedoes follow their target if they were fired at full lock-on.
 *
 * Asm reference: TRIGGER at lines 6514-6527, MANEUVER at lines 5529-5553, HOMINGVEL at lines
 * 6684-6697, SCREENCOLUMN and SCREENROW at lines 9408-9522.
 *
 * Only a kill or a new shot without lock-on ends the tracking. It steers by the positions of
 * the PLAYERs, so with another view open it goes by what that view shows of them.
 */

import { NEG, NUM_PLAYER_OBJECTS, POS_SIGN_POS } from '../constants';
import { GameState } from '../core/GameState';
import { HOMVELTAB } from '../data/CombatTables';
import { MAPTO80 } from '../data/MapTo80';
import { projection } from '../math/Projection';
import { ViewMode } from '../types';
import { isLockedOn } from './AttackComputer';
import { isEmptyTarget } from './Combat';

const LEFT_TORPEDO = 3;
const RIGHT_TORPEDO = 4;
/** The middle of the view in Player/Missile pixels */
const CENTER_COLUMN = 125;
const CENTER_ROW = 122;
/** Row of a PLAYER that is not in view */
const OFFSCREEN_ROW = 251;
/** Places of the chart markers, for position 0 (asm lines 7551-7578) */
const CHART_COLUMN = 61;
const CHART_ROW = 63;

/** A new shot decides for both torpedoes whether they follow a target, and which one */
export function noteTarget(state: GameState): void {
  state.homingTarget = state.plTracked;
  state.isTracking = isLockedOn(state) ? 1 : 0;
}

/** Phase 25, MANEUVER: aim both torpedoes at the target (asm lines 5524-5553) */
export function steerTorpedoes(state: GameState): void {
  if (state.warpState !== 0 || state.isStarbaseSector || state.isTracking === 0) return;

  const { homingTarget: target, playerColumn, playerRow } = state;
  // Rows count downwards. Both use the row of the left torpedo, and neither ever dives
  const rise = homingVelocity(Math.min(0, playerRow[target] - playerRow[LEFT_TORPEDO]));
  for (const i of [LEFT_TORPEDO, RIGHT_TORPEDO]) {
    state.obj.yVel[i] = rise;
    state.obj.xVel[i] = homingVelocity(playerColumn[i] - playerColumn[target]);
  }
}

/** ~ instead of - for negative differences, as in the ROM: they count one less */
function homingVelocity(difference: number): number {
  return difference >= 0
    ? NEG | HOMVELTAB[Math.min(7, difference)]
    : HOMVELTAB[Math.min(7, ~difference)];
}

/**
 * Phases 12-14: note where the PLAYERs are, in Player/Missile pixels as in the ROM. That
 * includes spent torpedoes. What is not in view keeps its column.
 *
 * Differs from the ROM in one detail: a damaged Long-Range Scan mirrors objects only on screen.
 */
export function notePlayerPositions(state: GameState): void {
  const { obj, viewMode, playerColumn, playerRow } = state;

  if (viewMode === ViewMode.GalacticChart) {
    if (state.warpState !== 0 || (state.count8 & 1) !== 0) return;
    playerColumn[LEFT_TORPEDO] = CHART_COLUMN + state.warpDepartureColumn;
    playerRow[LEFT_TORPEDO] = CHART_ROW + state.warpDepartureRow;
    playerColumn[RIGHT_TORPEDO] = CHART_COLUMN + state.warpArrivalColumn;
    playerRow[RIGHT_TORPEDO] = CHART_ROW + state.warpArrivalRow;
    return;
  }

  const isScan = viewMode === ViewMode.LongRangeScan;
  for (let i = 0; i < NUM_PLAYER_OBJECTS; i++) {
    if (isEmptyTarget(state, i)) continue; // The ROM moves dead ships on, here they have no position
    const isBehind = (obj.zSign[i] === POS_SIGN_POS) === (viewMode === ViewMode.Aft);
    if (!isScan && isBehind) {
      playerRow[i] = OFFSCREEN_ROW;
      continue;
    }

    const isRight = obj.xSign[i] === POS_SIGN_POS;
    const isUp = (isScan ? obj.zSign[i] : obj.ySign[i]) === POS_SIGN_POS;
    const columns = isScan ? scanOffset(isRight, obj.xHi[i]) : viewOffset(state, i, isRight, obj.xHi[i], obj.xLo[i]);
    const rows = isScan ? scanOffset(isUp, obj.zHi[i]) : viewOffset(state, i, isUp, obj.yHi[i], obj.yLo[i]);
    if (columns < 80) playerColumn[i] = isRight ? CENTER_COLUMN + columns : CENTER_COLUMN - columns - 1;
    if (rows >= 50 || columns >= 80) playerRow[i] = OFFSCREEN_ROW;
    else playerRow[i] = isUp ? CENTER_ROW - 2 * rows - 1 : CENTER_ROW + 2 * rows;
  }
}

/** Pixels from the middle for the high byte of a coordinate */
const scanOffset = (isPositive: boolean, hi: number): number => MAPTO80[isPositive ? hi : hi ^ 0xFF];

/** Pixels from the middle for a coordinate in the front or aft view */
function viewOffset(state: GameState, i: number, isPositive: boolean, hi: number, lo: number): number {
  const { zHi, zLo, zSign } = state.obj;
  const size = isPositive ? hi << 8 | lo : -(hi << 8 | lo) & 0xFFFF;
  return projection(size >> 8, size & 0xFF, zHi[i], zLo[i], zSign[i], state.viewMode);
}
