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

const LOW_ENERGY_PANEL = 0x44; // Pink (asm line 8801)
const FAILED_SHIELDS_PANEL = 0x26; // Orange (asm line 8823)

/**
 * Background of the title bar, status bar and Galactic Chart, as an Atari color: a warning
 * when shields are on but fail, or when energy is below 1000 (asm lines 8792-8826). Pass it
 * through a FlashLimiter.
 */
export function panelBackground(state: GameState): number {
  if (state.drainShields !== 0 && state.shieldsColor === 0) return FAILED_SHIELDS_PANEL;
  const isEnergyLow = state.energyHi < 0x10 && !state.isGameOver;
  return isEnergyLow && state.count256 >= 128 ? LOW_ENERGY_PANEL : PFCOLORTAB[9];
}

/** Game loops that a background color stays at least: at most 6 changes, so 3 flashes, a second */
const MIN_LOOPS_PER_COLOR = 10;

/**
 * Keeps the background from flashing more than three times a second when signals
 * overlap, when the player switches views quickly, or when damaged shields fail and
 * recover up to 15 times a second.
 */
export class FlashLimiter {
  private lastLoop = 0;
  /** Game loops since the last change. While paused there are none, so pictures count instead */
  private age = MIN_LOOPS_PER_COLOR;

  /** @param color Color to start from */
  constructor(private color = 0) {}

  apply(color: number, state: GameState): number {
    this.age += state.isPaused ? 1 : (state.count256 - this.lastLoop) & 0xFF;
    this.lastLoop = state.count256;
    if (color !== this.color && this.age >= MIN_LOOPS_PER_COLOR) {
      this.color = color;
      this.age = 0;
    }
    return this.color;
  }
}
