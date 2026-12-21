/**
 * Full-screen signals: the background of the space view tells the state of the shields,
 * a red alert and a hit. For every renderer.
 *
 * Asm reference: lines 3773-3789 and 4051-4063.
 */

import { GameState } from '../core/GameState';
import { PFCOLORTAB } from '../data/ColorTables';
import { HitBadness, ViewMode } from '../types';

export interface SignalColors {
  /** BGRCOLOR, as an Atari color */
  background: number;
  /** PF2COLOR: the brightest stars and our ship in the Long-Range Scan */
  bright: number;
}

const SCAN_BACKGROUND = 0xA0; // Dark blue green (asm line 4062)
const ALERT_BACKGROUND = 0x42; // Dark orange (asm line 3785)
const ALERT_BRIGHT = 0x4F; // Bright orange (asm line 3780)
const ALERT_BRIGHT_ON_RED = 0x60; // Dark purple blue (asm line 3786)

/**
 * The ROM picks a random color 60 times a second while the ship is hit (asm lines
 * 4052-4058). That could harm photosensitive players, so the port shows one steady
 * color from the same range.
 */
const HIT_BACKGROUND: Record<HitBadness.ShieldsHit | HitBadness.Destroyed, number> = {
  [HitBadness.ShieldsHit]: 0x52,
  [HitBadness.Destroyed]: 0x24,
};

/** Colors that the state of the game asks for. Pass the background through a FlashLimiter */
export function signalColors(state: GameState): SignalColors {
  const isRedPhase = (state.redAlertLife & 0x20) !== 0; // Switches every 32 game loops
  const bright = state.redAlertLife === 0 ? PFCOLORTAB[2]
    : isRedPhase ? ALERT_BRIGHT_ON_RED : ALERT_BRIGHT;

  let background = isRedPhase ? ALERT_BACKGROUND : state.shieldsColor;
  if (state.hitBadness !== HitBadness.NoHit) background = HIT_BACKGROUND[state.hitBadness];
  if (state.viewMode === ViewMode.LongRangeScan) background = SCAN_BACKGROUND;
  return { background, bright };
}

/** Game loops that a background color stays at least: at most 6 changes, so 3 flashes, a second */
const MIN_LOOPS_PER_COLOR = 10;

/**
 * Keeps the background from flashing more than three times a second when signals
 * overlap, or when damaged shields fail and recover up to 15 times a second.
 */
export class FlashLimiter {
  private color = 0;
  private view: ViewMode | null = null;
  private changedAt = 0;

  apply(color: number, state: GameState): number {
    const age = (state.count256 - this.changedAt) & 0xFF;
    const isNewView = state.viewMode !== this.view;
    if (isNewView || (color !== this.color && age >= MIN_LOOPS_PER_COLOR)) {
      this.color = color;
      this.view = state.viewMode;
      this.changedAt = state.count256;
    }
    return this.color;
  }
}
