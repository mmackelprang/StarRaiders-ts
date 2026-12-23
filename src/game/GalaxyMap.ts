/**
 * Galactic Chart Zylon unit movement.
 *
 * Asm reference: Lines 8883-9096.
 *
 * Zylon units move on the 16×8 galactic chart toward starbases.
 * They take a turn every 50 stardate clock ticks of 41 game loops (34 seconds). The first
 * turn, and the one after a starbase was surrounded, comes after 100 ticks (68 seconds).
 */

import { GameState } from '../core/GameState';
import { COMPASSOFFTAB, MOVEPROBTAB } from '../data/GalaxyTables';
import { GC_COLUMNS, GC_SECTORS, HUNT_TIMER_RESET, ZYLON_TIMER_INIT, ZYLON_TIMER_RESET } from '../constants';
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

  if (chooseHuntedStarbase(state)) {
    moveZylonUnits(state);
    warnOfSurroundedStarbase(state);
  }

  // Check if all Zylons eliminated (win condition)
  if (countZylons(state) === 0) endMission(state, 'complete');
}

/**
 * Keep hunting the same starbase for 8 turns, or until it is gone. Returns false if there
 * is no starbase left: then no unit moves. Asm reference: lines 8939-8976.
 */
function chooseHuntedStarbase(state: GameState): boolean {
  state.huntTimer--;
  if (state.huntTimer >= 0 && state.galaxyMap[state.huntSector] === STARBASE) return true;

  state.huntTimer = HUNT_TIMER_RESET;
  let sector = GC_SECTORS - 1;
  for (let i = 0; i < 128; i++) {
    sector = randomByte() & 0x7F;
    if (state.galaxyMap[sector] === STARBASE) break;
  }
  // Not found by chance: search from the last sector
  if (state.galaxyMap[sector] !== STARBASE) sector = state.galaxyMap.lastIndexOf(STARBASE);
  if (sector < 0) return false;
  state.huntSector = sector;
  return true;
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
  if (state.godMode) return; // God mode: no starbase is lost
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
    state.zylonUnitTimer = ZYLON_TIMER_INIT;
    sendMessage(state, 0x13); // "STARBASE SURROUNDED"
    return;
  }
}

/** Set in the sector type of a unit that has moved in this turn */
const MOVED = 0x20;

/** Each unit moves as a whole, by one sector at most. Asm reference: lines 8979-8989. */
function moveZylonUnits(state: GameState): void {
  for (let i = 0; i < GC_SECTORS; i++) moveZylonUnit(state, i);
  for (let i = 0; i < GC_SECTORS; i++) state.galaxyMap[i] &= ~MOVED;
}

/** "Block distance" between a sector and the hunted starbase. Asm reference: lines 9034-9052. */
function huntDistance(state: GameState, sector: number): number {
  const columns = (sector & 0x0F) - (state.huntSector & 0x0F);
  const rows = (sector >> 4) - (state.huntSector >> 4);
  return Math.abs(columns) + Math.abs(rows);
}

/**
 * Move the unit in a sector to the first free sector that is closer to the hunted starbase,
 * or else to the first one that is as close. So units next to a starbase change places until
 * they surround it. As in the ROM, a unit may leave the chart on its left or right side and
 * come in on the other. Asm reference: lines 9016-9095.
 */
function moveZylonUnit(state: GameState, sector: number): void {
  const map = state.galaxyMap;
  const unit = map[sector];
  if (unit > SectorType.Zylon4) return; // A starbase, or a unit that has moved
  if (randomByte() >= MOVEPROBTAB[unit]) return; // Always for an empty sector
  if (sector === state.currentSector) return;

  const distance = huntDistance(state, sector);
  for (const limit of [distance, distance + 1]) {
    for (let direction = 7; direction >= 0; direction--) {
      const newSector = sector + COMPASSOFFTAB[direction];
      if (newSector < 0 || newSector >= GC_SECTORS) continue;
      if (huntDistance(state, newSector) >= limit) continue;
      if (map[newSector] !== SectorType.Empty || newSector === state.currentSector) continue;
      map[newSector] = unit | MOVED;
      map[sector] = SectorType.Empty;
      return;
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
