/**
 * Scoring, rank, and class calculation.
 *
 * Asm reference: GAMEOVER2 at lines 7452-7493, RANKTAB/CLASSTAB.
 * The end of a mission itself is in Mission.ts.
 *
 * Score: +6 per Zylon kill, -3 per starbase destroyed, -18 per starbase besieged,
 * -1 per 100 energy units and per move of the Zylon units.
 * Rank: 19 levels from "Galactic Cook" to "Star Commander".
 * Class: 5 levels (5=worst, 1=best).
 */

import { GameState } from '../core/GameState';
import { BONUSTAB, CLASSTAB, RANK_NAMES } from '../data/RankTables';

/** Game over outcome */
export const enum GameOverOutcome {
  MissionComplete = 0,
  MissionAborted = 1,
  ShipDestroyed = 2,
}

/** Computed final score result */
export interface ScoreResult {
  totalScore: number;
  rankIndex: number;
  rankName: string;
  classNumber: number;
}

/**
 * Calculate final score and rank after game over.
 * @param state Game state
 * @param outcome How the game ended
 */
export function calculateFinalScore(state: GameState, outcome: GameOverOutcome): ScoreResult {
  // Add mission bonus
  const bonus = BONUSTAB[outcome][state.missionLevel];
  const totalScore = Math.max(0, state.score + bonus);

  // Rank: bits B8..4 of total score, clamped to 0..18
  const rankIndex = Math.min((totalScore >>> 4) & 0x1F, 18);

  // Class: bits depend on rank range
  let classIndex: number;
  if (totalScore >>> 4 > 18) {
    classIndex = 15; // Above the highest rank (asm lines 7475-7478)
  } else if (rankIndex === 0 || (rankIndex >= 11 && rankIndex <= 14)) {
    classIndex = totalScore & 0x0F;
  } else {
    classIndex = ((totalScore >>> 1) & 0x0F) ^ 0x08;
  }
  classIndex = Math.min(classIndex, 15);
  const classNumber = CLASSTAB[classIndex];

  return {
    totalScore,
    rankIndex,
    rankName: RANK_NAMES[rankIndex],
    classNumber,
  };
}
