/**
 * How long the ROM works on a game loop. It slows down when much is on the screen, and with it
 * the whole game: ships, torpedoes, clock and energy. Pacer.ts turns the work into time.
 *
 * The numbers are processor cycles, rounded, from about a million loops of the ROM in an emulator.
 * They follow only from the state of the game, so a game is the same on every computer.
 */

import { GameState } from './GameState';
import { NUMSPCOBJ_NORM } from '../constants';
import { ViewMode } from '../types';

/** Cycles that a frame of 1/60 second leaves for the game, after the display and the vertical blank */
export const FRAME = 21_600;

const SPACE_VIEW = 7_600;
const SCAN = 10_800;
const CHART = 5_300;
/** Finding the sector under the cursor, except during a warp */
const CHART_CURSOR = 6_000;
/** Projecting one object, visible or not, that lies in the direction of view */
const PROJECTION = 1_040;
/** Turning one object around one axis (ROTATE, asm 9200 on) */
const ROTATION = 263;
/** Explosion fragments and star trails: as soon as there are any, and for each of them */
const FRAGMENTS = 900;
const FRAGMENT = 440;
const FRAGMENT_ON_SCAN = 100;

/** Drawing the view anew: after a change of view, a transfer, and the keys T, S and C (UPDSCREEN, asm 7251) */
export const REDRAW_WORK = 64_000;
/** Writing a new message into the title line (UPDTITLE, asm 7722) */
export const TITLE_WORK = 14_300;
/** Placing the fragments of an explosion (INITEXPL, asm 5853) */
export const EXPLOSION_WORK = 8_100;

/** Work of the game step that starts now. What happens in it adds more to GameState.work */
export function stepWork(state: GameState): number {
  const { viewMode } = state;
  const isChart = viewMode === ViewMode.GalacticChart;
  const objects = state.maxSpaceObjIndex + 1;
  const fragments = Math.max(0, objects - NUMSPCOBJ_NORM);

  let work = fragments * FRAGMENT + (fragments > 0 ? FRAGMENTS : 0);
  if (isChart) return work + CHART + (state.warpState === 0 ? CHART_CURSOR : 0);

  // Nobody steers after the end of a mission
  const axes = state.isGameOver ? 0 : Math.abs(state.joystickX) + Math.abs(state.joystickY);
  work += axes * objects * ROTATION;
  if (viewMode === ViewMode.LongRangeScan) return work + SCAN + fragments * FRAGMENT_ON_SCAN;

  const ahead = viewMode === ViewMode.Front ? 1 : 0;
  for (let i = 0; i < objects; i++) if (state.obj.zSign[i] === ahead) work += PROJECTION;
  return work + SPACE_VIEW;
}
