/**
 * Long-Range Scan: a map of nearby space from above, with space ahead in the upper half.
 *
 * Asm reference: lines 3562-3590 and 3681-3694, our ship in DRAWLINESTAB at lines 10630-10644.
 *
 * Stars and explosions are single pixels of the PLAYFIELD. Ships, the starbase and torpedoes
 * are dots that change colour at random, so that they stand out.
 */

import { GameState } from '../core/GameState';
import { PFCOLORTAB } from '../data/ColorTables';
import { DrawLine, SHIP_LINES } from '../data/DrawLines';
import { LINES_PER_ROW, NUM_PLAYER_OBJECTS, PF_CENTER_Y } from '../constants';
import { isPlayerPresent } from '../game/Combat';
import { shapeAt } from '../game/DrawnShapes';
import { scanPosition } from '../game/Scan';
import { SubSystem, ViewMode } from '../types';
import { drawLines } from './AttackComputerRenderer';
import { playersBackToFront, renderShape } from './PlayerRenderer';
import { shimmer } from './Shimmer';

/** The ROM's middle row, which DRAWLINESTAB refers to */
const ROM_CENTER_Y = 50;

export class LongRangeScanRenderer {
  /**
   * @param state Game state
   * @param imageData Target image buffer
   * @param pfYOffset Y offset of playfield area in the image
   */
  render(state: GameState, imageData: ImageData, pfYOffset: number): void {
    if (state.viewMode !== ViewMode.LongRangeScan) return;

    // As in the ROM, our ship comes from the same routine as the Attack Computer and goes
    // with it when that is destroyed (asm lines 4211-4212)
    if (state.subsystemDamage[SubSystem.Computer] < 2) {
      const shipYOffset = pfYOffset + (PF_CENTER_Y - ROM_CENTER_Y) * LINES_PER_ROW;
      drawLines(SHIP_LINES, PFCOLORTAB[0], imageData, shipYOffset);
    }

    if (state.subsystemDamage[SubSystem.SectorScan] >= 2) return;

    const stars: DrawLine[] = [];
    for (let i = NUM_PLAYER_OBJECTS; i <= state.maxSpaceObjIndex; i++) {
      const place = this.position(state, i);
      if (place) stars.push([place.column, place.row, 'right', 1]);
    }
    drawLines(stars, PFCOLORTAB[0], imageData, pfYOffset);

    for (const i of playersBackToFront(state)) {
      if (!isPlayerPresent(state, i)) continue;
      const place = this.position(state, i);
      const shape = place && shapeAt(state, i, place.column, place.row);
      if (shape) renderShape(shape, Math.floor(random(state, i) * 256), imageData, pfYOffset);
    }
  }

  /** A damaged scan puts each object ahead or behind at random in every loop (asm lines 9493-9498) */
  private position(state: GameState, i: number) {
    const isDamaged = state.subsystemDamage[SubSystem.SectorScan] === 1;
    return isDamaged ? scanPosition(state, i, random(state, i + 100) < 0.5) : scanPosition(state, i);
  }
}

/** Display only, and the same for the same loop */
const random = (state: GameState, n: number) => shimmer(state.count256 * 256 + n);
