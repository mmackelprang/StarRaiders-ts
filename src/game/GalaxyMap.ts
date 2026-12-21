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
import { BeepPattern, SectorType, SubSystem } from '../types';
import { endMission } from './Mission';

const STARBASE = SectorType.Starbase;

/**
 * Update Zylon movement on the Galactic Chart (Phase 25).
 * Called every frame; internally timer-gated.
 */
export function updateGalaxyMovement(state: GameState): void {
  if (state.isGameOver) return;

  // Only decrement timer every 40 game loops (clock tick)
  if (state.clockTimer !== 0) return;

  state.zylonUnitTimer--;
  if (state.zylonUnitTimer >= 0) return;

  // Reset timer
  state.zylonUnitTimer = ZYLON_TIMER_RESET;

  // Decrement score by 1 for time passing
  state.score--;

  destroySurroundedStarbases(state);

  // Update hunt target periodically
  state.huntTimer--;
  if (state.huntTimer < 0) {
    state.huntTimer = 7;
    pickHuntTarget(state);
  }

  // Move each Zylon unit
  if (state.huntSector >= 0) {
    moveZylonUnits(state);
    warnOfSurroundedStarbase(state);
  }

  // Check if all Zylons eliminated (win condition)
  if (countZylons(state) === 0) endMission(state, 'complete');
}

/** Pick a random starbase as the hunt target. */
function pickHuntTarget(state: GameState): void {
  // Collect all starbase sectors
  const starbases: number[] = [];
  for (let i = 0; i < GC_SECTORS; i++) {
    if (state.galaxyMap[i] === 5) starbases.push(i);
  }

  if (starbases.length === 0) {
    state.huntSector = -1;
    return;
  }

  state.huntSector = starbases[randomByte() % starbases.length];
}

/**
 * True if the sectors to the north, east, south and west are occupied. The ROM reads other
 * memory for a sector at the edge of the chart, where it never places a starbase; here such
 * a sector is never surrounded. Asm reference: ISSURROUNDED at lines 9713-9720.
 */
function isSurrounded(state: GameState, sector: number): boolean {
  const column = sector % GC_COLUMNS;
  if (column === 0 || column === GC_COLUMNS - 1) return false;
  return [-1, 1, -GC_COLUMNS, GC_COLUMNS].every(offset => (state.galaxyMap[sector + offset] ?? 0) !== 0);
}

const isRadioDestroyed = (state: GameState) => state.subsystemDamage[SubSystem.SubSpaceRadio] >= 2;

function sendMessage(state: GameState, titlePhrase: number): void {
  state.newTitlePhrase = titlePhrase;
  state.soundQueue.push({ type: 'beep', pattern: BeepPattern.StarbaseMessage });
}

/** Starbases that are still surrounded are lost. Asm reference: lines 8901-8936. */
function destroySurroundedStarbases(state: GameState): void {
  let isLost = false;
  for (let i = 0; i < GC_SECTORS; i++) {
    if (state.galaxyMap[i] !== STARBASE || !isSurrounded(state, i)) continue;
    state.galaxyMap[i] = 2; // Replace with 2 Zylon ships
    state.starbasesDestroyed++;
    state.score -= 18;
    isLost = true;
  }
  if (isLost && !isRadioDestroyed(state)) sendMessage(state, 0x15); // "STARBASE DESTROYED"
}

/**
 * Report a starbase that has just been surrounded, and give our ship more time to save it.
 * Without a radio there is neither (asm lines 8991-9008).
 */
function warnOfSurroundedStarbase(state: GameState): void {
  if (isRadioDestroyed(state)) return;
  for (let i = 0; i < GC_SECTORS; i++) {
    if (state.galaxyMap[i] !== STARBASE || !isSurrounded(state, i)) continue;
    state.zylonUnitTimer = 99;
    sendMessage(state, 0x13); // "STARBASE SURROUNDED"
    return;
  }
}

/** Move Zylon units toward the hunted starbase. */
function moveZylonUnits(state: GameState): void {
  const huntColumn = state.huntSector & 0x0F;
  const huntRow = (state.huntSector >>> 4) & 0x07;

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

/** Count the Zylon ships in all sectors of the Galactic Chart. */
export function countZylons(state: GameState): number {
  let count = 0;
  for (let i = 0; i < GC_SECTORS; i++) {
    const val = state.galaxyMap[i];
    if (val >= 1 && val <= 4) count += val;
  }
  return count;
}
