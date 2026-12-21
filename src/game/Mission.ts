/**
 * End of a mission and the end screen.
 *
 * Asm reference: GAMEOVER and GAMEOVER2 at lines 7434-7493.
 */

import { GameState } from '../core/GameState';
import { NUMSPCOBJ_ALL, NUMSPCOBJ_NORM } from '../constants';
import { DockState, MissionEndReason, ShapeType, ViewMode } from '../types';
import { calculateFinalScore, GameOverOutcome } from './Scoring';

/** Bonus row per reason. Zero energy counts as an aborted mission (asm line 9894). */
const OUTCOME: Record<MissionEndReason, GameOverOutcome> = {
  complete: GameOverOutcome.MissionComplete,
  aborted: GameOverOutcome.MissionAborted,
  energy: GameOverOutcome.MissionAborted,
  destroyed: GameOverOutcome.ShipDestroyed,
};

/** The end screen ignores the trigger for this many frames */
export const END_SCREEN_DELAY = 60;

/**
 * End the mission: work out the rank and shut down our ship.
 * The only code that sets isGameOver.
 */
export function endMission(state: GameState, reason: MissionEndReason): void {
  if (state.isGameOver) return;

  const { rankName, classNumber, totalScore } = calculateFinalScore(state, OUTCOME[reason]);
  state.missionResult = { reason, rankName, classNumber, totalScore };
  state.endScreenFrames = 0;
  state.isGameOver = true;
  state.isDemoMode = true;
  state.isPaused = false;

  state.newVelocity = 0;
  state.velocityHi = 0;
  state.drainEngines = 0;
  state.drainShields = 0;
  state.shieldsColor = 0;
  state.drainAttComp = 0;
  state.redAlertLife = 0;
  state.dockState = DockState.NotDocked;
  state.torpedoLife = [0, 0];
  state.titlePhrase = 0xFF;
  state.newTitlePhrase = 0xFF;
  state.titleLifetime = 0;
  state.queuedTitlePhrase = 0;

  if (state.warpState !== 0) {
    state.warpState = 0;
    state.shapeType[3] = ShapeType.PhotonTorpedo; // Remove the target marker
    // Remove star trails, but not an explosion, which uses the same objects
    state.maxSpaceObjIndex = (state.explLife > 0 ? NUMSPCOBJ_ALL : NUMSPCOBJ_NORM) - 1;
  }

  // The end screen is shown over the stars. A ship destroyed behind us still explodes there.
  const staysAft = reason === 'complete' && state.viewMode === ViewMode.Aft;
  if (state.viewMode !== ViewMode.Front && !staysAft) {
    state.viewMode = ViewMode.Front;
    state.shipView = 0;
    state.initStars();
  }
}

/**
 * Advance the end screen by one frame.
 *
 * @returns true if a new trigger press dismissed it
 */
export function updateEndScreen(state: GameState, trigger: boolean): boolean {
  const isPressed = trigger && state.oldTrig0 === 1;
  state.oldTrig0 = trigger ? 0 : 1;
  if (state.endScreenFrames < END_SCREEN_DELAY) {
    state.endScreenFrames++;
    return false;
  }
  return isPressed;
}
