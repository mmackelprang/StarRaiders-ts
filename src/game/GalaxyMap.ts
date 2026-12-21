/**
 * Galactic Chart Zylon unit movement.
 *
 * Asm reference: Lines 8883-9096.
 *
 * Zylon units move on the 16×8 galactic chart toward starbases.
 * Timer-driven: every ~49 game loops (after initial 100), one movement tick.
 * Each movement: pick target starbase, find shortest path via COMPASSOFFTAB.
 */

import { GameState } from '../core/GameState';
import { COMPASSOFFTAB, MOVEPROBTAB } from '../data/GalaxyTables';
import { GC_COLUMNS, GC_ROWS, GC_SECTORS, ZYLON_TIMER_RESET } from '../constants';
import { randomByte } from '../math/FixedPoint';

/** The sector being hunted (a starbase) */
let huntSector = -1;
let huntColumn = 0;
let huntRow = 0;
let huntTimer = 7;

/**
 * Update Zylon movement on the Galactic Chart (Phase 25).
 * Called every frame; internally timer-gated.
 */
export function updateGalaxyMovement(state: GameState): void {
  // Only decrement timer every 40 game loops (clock tick)
  if (state.clockTimer !== 0) return;

  state.zylonUnitTimer--;
  if (state.zylonUnitTimer >= 0) return;

  // Reset timer
  state.zylonUnitTimer = ZYLON_TIMER_RESET;

  // Decrement score by 1 for time passing
  state.score = Math.max(0, state.score - 1);

  // Check for surrounded starbases
  checkStarbasesSurrounded(state);

  // Update hunt target periodically
  huntTimer--;
  if (huntTimer < 0) {
    huntTimer = 7;
    pickHuntTarget(state);
  }

  // Move each Zylon unit
  if (huntSector >= 0) {
    moveZylonUnits(state);
  }

  // Check if all Zylons eliminated (win condition)
  if (countZylons(state) === 0 && !state.isGameOver) {
    state.newTitlePhrase = 0x35; // "MISSION COMPLETE"
    state.isGameOver = true;
    state.isDemoMode = true;
  }
}

/** Pick a random starbase as the hunt target. */
function pickHuntTarget(state: GameState): void {
  // Collect all starbase sectors
  const starbases: number[] = [];
  for (let i = 0; i < GC_SECTORS; i++) {
    if (state.galaxyMap[i] === 5) starbases.push(i);
  }

  if (starbases.length === 0) {
    huntSector = -1;
    return;
  }

  huntSector = starbases[randomByte() % starbases.length];
  huntColumn = huntSector & 0x0F;
  huntRow = (huntSector >>> 4) & 0x07;
}

/** Check if any starbase is surrounded by Zylons (all 8 neighbors occupied). */
function checkStarbasesSurrounded(state: GameState): void {
  for (let i = 0; i < GC_SECTORS; i++) {
    if (state.galaxyMap[i] !== 5) continue;

    // Check all 8 adjacent sectors
    let surrounded = true;

    for (let d = 0; d < 8; d++) {
      const offset = COMPASSOFFTAB[d];
      const neighbor = i + offset;
      const nCol = neighbor & 0x0F;
      const nRow = (neighbor >>> 4) & 0x07;

      // Check bounds
      if (nCol < 0 || nCol >= GC_COLUMNS || nRow < 0 || nRow >= GC_ROWS) {
        surrounded = false;
        break;
      }
      if (neighbor < 0 || neighbor >= GC_SECTORS) {
        surrounded = false;
        break;
      }

      // Check if Zylon occupied
      const val = state.galaxyMap[neighbor];
      if (val === 0 || val === 5) {
        surrounded = false;
        break;
      }
    }

    if (surrounded) {
      // Starbase destroyed by siege
      state.galaxyMap[i] = 2; // Replace with 2 Zylon ships
      state.starbasesDestroyed++;
      state.score = Math.max(0, state.score - 18);
      state.zylonUnitTimer = 99; // Reset to longer timer
    }
  }
}

/** Move Zylon units toward the hunted starbase. */
function moveZylonUnits(state: GameState): void {
  for (let i = 0; i < GC_SECTORS; i++) {
    const val = state.galaxyMap[i];
    if (val < 1 || val > 4) continue; // Only Zylon sectors
    if (i === state.currentSector) continue; // Skip player's sector

    // Movement probability check
    if (randomByte() > MOVEPROBTAB[val]) continue;

    const col = i & 0x0F;
    const row = (i >>> 4) & 0x07;

    // Current distance to hunt target
    const curDist = Math.abs(col - huntColumn) + Math.abs(row - huntRow);

    // Try all 9 directions, find the one that minimizes distance
    let bestDir = -1;
    let bestDist = curDist;

    for (let d = 0; d < 9; d++) {
      const offset = COMPASSOFFTAB[d];
      const neighbor = i + offset;
      const nCol = neighbor & 0x0F;
      const nRow = (neighbor >>> 4) & 0x07;

      // Bounds check
      if (nCol < 0 || nCol >= GC_COLUMNS || nRow < 0 || nRow >= GC_ROWS) continue;
      if (neighbor < 0 || neighbor >= GC_SECTORS) continue;

      // Must be empty
      if (state.galaxyMap[neighbor] !== 0) continue;
      // Can't be player's sector
      if (neighbor === state.currentSector) continue;

      const dist = Math.abs(nCol - huntColumn) + Math.abs(nRow - huntRow);
      if (dist < bestDist) {
        bestDist = dist;
        bestDir = d;
      }
    }

    if (bestDir >= 0) {
      const newSector = i + COMPASSOFFTAB[bestDir];
      // Move one ship to the new sector
      state.galaxyMap[newSector] = 1;
      state.galaxyMap[i] = val - 1 === 0 ? 0 : val - 1;
    }
  }
}

/** Count total Zylon units on the map. */
function countZylons(state: GameState): number {
  let count = 0;
  for (let i = 0; i < GC_SECTORS; i++) {
    const val = state.galaxyMap[i];
    if (val >= 1 && val <= 4) count += val;
  }
  return count;
}
