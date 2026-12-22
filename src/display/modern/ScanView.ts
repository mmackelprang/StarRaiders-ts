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
/** A damaged scan makes up its mind anew about each object after this many game steps */
const ECHO_STEPS = 20;
const ECHO_FADE_STEPS = 6;
const COLOR_STEPS = 16;
const FADE_IN_STEPS = 10;

/** How much of an object a damaged scan shows at the false place: all or nothing, with a short fade between them */
function echoShare(time: number, i: number): number {
  const n = Math.floor(time / ECHO_STEPS);
  // Of every two decisions one is false, so the scan never seems sure for long
  const isFalse = (k: number) => ((shimmer(Math.floor(k / 2) * 256 + i + 100) < 0.5) === (k % 2 === 0) ? 1 : 0);
  const part = clamp((time - n * ECHO_STEPS) / ECHO_FADE_STEPS, 0, 1);
  return isFalse(n - 1) + (isFalse(n) - isFalse(n - 1)) * part;
}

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
        this.eachPlace(state, i, alpha, time, (x, y, opacity) => {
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
        this.eachPlace(state, i, alpha, time, (x, y, opacity) => this.drawBlip(ctx, x, y, color, opacity));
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

  /** Where an object is shown: once, or while a damaged scan is unsure also at the false place */
  private eachPlace(
    state: GameState, i: number, alpha: number, time: number, draw: (x: number, y: number, opacity: number) => void,
  ): void {
    const object = this.motion.view(i, alpha);
    if (!object) return;
    const fadeIn = i < NUM_PLAYER_OBJECTS ? 1 : clamp((object.age + 1) / FADE_IN_STEPS, 0, 1);
    const echo = state.subsystemDamage[SubSystem.SectorScan] === 1 ? echoShare(time, i) : 0;
    for (const [z, share] of [[object.z, 1 - echo], [-object.z, echo]]) {
      const place = share > 0 ? placeOf(object, z) : null;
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
