/**
 * Long-Range Scan: space from above, with space ahead in the upper half. See LongRangeScanRenderer.ts
 * for what it shows, and game/Scan.ts for where.
 */

import {
  LINES_PER_ROW, NUM_PLAYER_OBJECTS, PF_CENTER_X, PF_CENTER_Y, PF_HEIGHT, PF_LINES, PF_WIDTH, PIXEL_ASPECT,
} from '../../constants';
import { GameState } from '../../core/GameState';
import { SubSystem } from '../../types';
import { playersBackToFront } from '../PlayerRenderer';
import { shimmer } from '../Shimmer';
import { clamp, COLORS, css, fillIcon, Glows, mix, paletteColor, RGB, WHITE } from './Paint';
import { Motion, MovingObject } from './Motion';
import { SCAN_SHIP } from './Shapes';

/** Columns, and rows, per KM: MAPTO80 with decimals */
const SCALE = 81 / 0x10000;
/** Middle of our ship, which has its nose at the middle of the scan */
const SHIP_Y = (PF_CENTER_Y + 2.5) * LINES_PER_ROW;
const COLOR_STEPS = 16;
const FADE_IN_STEPS = 10;

/** Any colour, as in the ROM, but gliding, and always bright enough to be seen */
function blipColor(time: number, i: number): RGB {
  const n = Math.floor(time / COLOR_STEPS);
  const at = (k: number) => paletteColor(Math.floor(shimmer(k * 256 + i) * 16) << 4, 11);
  return mix(at(n), at(n + 1), time / COLOR_STEPS - n);
}

export class ScanView {
  constructor(private readonly motion: Motion, private readonly glows: Glows) {}

  /** Draw into the current transform, with the origin at the top left of the space view */
  draw(ctx: CanvasRenderingContext2D, state: GameState, alpha: number, background: RGB): void {
    const time = this.motion.time(alpha);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, PF_WIDTH * PIXEL_ASPECT, PF_LINES);
    ctx.clip();
    ctx.fillStyle = css(background);
    ctx.fillRect(0, 0, PF_WIDTH * PIXEL_ASPECT, PF_LINES);

    if (state.subsystemDamage[SubSystem.SectorScan] < 2) {
      for (let i = NUM_PLAYER_OBJECTS; i <= state.maxSpaceObjIndex; i++) {
        this.eachPlace(state, i, alpha, (x, y, opacity) => {
          ctx.fillStyle = css(COLORS.line, opacity);
          ctx.beginPath();
          ctx.arc(x, y, 0.95, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    }
    // Our ship goes when the Attack Computer is destroyed, as in classic graphics
    if (state.subsystemDamage[SubSystem.Computer] < 2) {
      ctx.fillStyle = css(mix(COLORS.line, WHITE, 0.25));
      fillIcon(ctx, SCAN_SHIP, (PF_CENTER_X + 0.5) * PIXEL_ASPECT, SHIP_Y, 1);
    }
    if (state.subsystemDamage[SubSystem.SectorScan] < 2) {
      for (const i of playersBackToFront(state)) {
        const color = blipColor(time, i);
        this.eachPlace(state, i, alpha, (x, y, opacity) => this.drawBlip(ctx, x, y, color, opacity));
      }
    }
    ctx.restore();
  }

  private drawBlip(ctx: CanvasRenderingContext2D, x: number, y: number, color: RGB, opacity: number): void {
    this.glows.draw(ctx, x, y, 5, color, 0.55 * opacity);
    ctx.fillStyle = css(mix(color, WHITE, 0.35), opacity);
    ctx.beginPath();
    ctx.arc(x, y, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }

  /**
   * Where an object is shown: once, or by a damaged scan at the true and the false place, both at half
   * strength. The ROM shows it at one of them at random 60 times a second, which looks much the same
   */
  private eachPlace(
    state: GameState, i: number, alpha: number, draw: (x: number, y: number, opacity: number) => void,
  ): void {
    const object = this.motion.view(i, alpha);
    if (!object) return;
    const fadeIn = i < NUM_PLAYER_OBJECTS ? 1 : clamp((object.age + 1) / FADE_IN_STEPS, 0, 1);
    const isUnsure = state.subsystemDamage[SubSystem.SectorScan] === 1;
    const share = isUnsure ? 0.5 : 1;
    for (const z of isUnsure ? [object.z, -object.z] : [object.z]) {
      const place = placeOf(object, z);
      if (place) draw(place.x, place.y, share * fadeIn);
    }
  }
}

function placeOf(object: MovingObject, z: number): { x: number; y: number } | null {
  const columns = object.x * SCALE;
  const rows = z * SCALE;
  if (Math.abs(columns) >= PF_CENTER_X || Math.abs(rows) >= PF_HEIGHT / 2) return null;
  return { x: (PF_CENTER_X + columns) * PIXEL_ASPECT, y: (PF_CENTER_Y - rows) * LINES_PER_ROW };
}
