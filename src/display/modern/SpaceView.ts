/**
 * The front and aft view as smooth shapes.
 *
 * Everything is drawn in classic scan lines from the top left of the space view, in both
 * directions, so circles are round. Columns are PIXEL_ASPECT lines wide.
 */

import { LINES_PER_ROW, MAX_SPACE_OBJECTS, NUMSPCOBJ_NORM, NUM_PLAYER_OBJECTS, PF_LINES, PF_WIDTH, PIXEL_ASPECT } from '../../constants';
import { GameState } from '../../core/GameState';
import { PFCOLORTAB } from '../../data/ColorTables';
import { PLSHAPBRITTAB, PLSHAPCOLORTAB } from '../../data/ShapeMetadata';
import { ShapeType, ViewMode } from '../../types';
import { atariColorToRGB } from '../AtariPalette';
import { playersBackToFront } from '../PlayerRenderer';
import { shimmer } from '../Shimmer';
import { AttackComputer } from './AttackComputer';
import { clamp, css, Glows, mix, outlinePath, paletteColor, RGB, WHITE } from './Paint';
import { Motion, MovingObject, projectSmooth } from './Motion';
import { OUTLINES, Outline, shapeColumns, WARP_MARKER } from './Shapes';

/** PLAYER objects from here on are not shown (asm lines 3736-3737) */
const VANISHING_DISTANCE = 0x2000;
/** Radius of a dot as large as the smallest classic sprite, 1 column by 2 lines */
const DOT_RADIUS = Math.sqrt(2 * PIXEL_ASPECT / Math.PI);
/** Mean brightness of a classic starbase, at every distance */
const STARBASE_BRIGHTNESS = 7.5;
/** A star trail is 6 objects, this far apart (INITTRAIL, asm line 5053 on) */
const TRAIL_STEP = 80;
const TRAIL_LENGTH = 6 * TRAIL_STEP;
/** New stars fade in over this many game steps */
const STAR_FADE_IN = 10;
/** In hyperspace they cross the view too fast for that */
const STREAK_FADE_IN = 3;
const FIRST_FRAGMENT = NUMSPCOBJ_NORM;
/** Duration of the flash at the start of an explosion, in game steps */
const FLASH_STEPS = 14;
/** explLife after the step in which an explosion started */
const FIRST_EXPL_LIFE = 0x7F;

/** Star colours in the middle and far away. The nearest have the bright signal colour (asm lines 11463-11465) */
const [MIDDLE_STAR, FAR_STAR] = [PFCOLORTAB[1], PFCOLORTAB[0]].map(atariColorToRGB);

/** Brightness of a PLAYER, changing evenly with distance (PLSHAPBRITTAB) */
function brightnessAt(distance: number): number {
  const place = clamp(distance / 0x100 - 0.5, 0, 15);
  const from = Math.min(14, Math.floor(place));
  return PLSHAPBRITTAB[from] + (PLSHAPBRITTAB[from + 1] - PLSHAPBRITTAB[from]) * (place - from);
}

interface Spot {
  x: number;
  y: number;
  distance: number;
  object: MovingObject;
}

// Trails are created from near to far in falling slots, which wrap around (INITTRAIL)
const nearerSlot = (i: number) => (i === MAX_SPACE_OBJECTS - 1 ? FIRST_FRAGMENT : i + 1);
const fartherSlot = (i: number) => (i === FIRST_FRAGMENT ? MAX_SPACE_OBJECTS - 1 : i - 1);

function isSameTrail(near: Spot, far: Spot): boolean {
  const [a, b] = [near.object, far.object];
  const step = Math.abs(b.z - a.z);
  return step > 0 && step < 1.5 * TRAIL_STEP && Math.abs(a.x - b.x) < TRAIL_STEP && Math.abs(a.y - b.y) < TRAIL_STEP;
}

export class SpaceView {
  private readonly attackComputer = new AttackComputer();
  /** Colour of the nearest stars in the picture being drawn */
  private nearStar: RGB = WHITE;

  constructor(private readonly motion: Motion, private readonly glows: Glows) {}

  /**
   * Draw into the current transform, with the origin at the top left of the space view
   * @param bright Colour of the nearest stars
   */
  draw(ctx: CanvasRenderingContext2D, state: GameState, alpha: number, background: RGB, bright: RGB): void {
    const time = this.motion.time(alpha);
    this.nearStar = bright;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, PF_WIDTH * PIXEL_ASPECT, PF_LINES);
    ctx.clip();
    ctx.fillStyle = css(background);
    ctx.fillRect(0, 0, PF_WIDTH * PIXEL_ASPECT, PF_LINES);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const spots = Array.from({ length: MAX_SPACE_OBJECTS }, (_, i) => this.spot(state, i, alpha));
    this.drawStars(ctx, state, spots);
    this.drawFragments(ctx, state, spots);
    // Ships fly in front of the crosshairs, but not in the front view of a starbase sector (asm lines 6022-6033)
    const isOnTop = state.isStarbaseSector && state.viewMode === ViewMode.Front;
    if (!isOnTop) this.attackComputer.draw(ctx, state, time);
    for (const i of playersBackToFront(state)) {
      const spot = spots[i];
      if (spot && spot.distance < VANISHING_DISTANCE) this.drawPlayer(ctx, state, i, spot, time);
    }
    if (isOnTop) this.attackComputer.draw(ctx, state, time);
    ctx.restore();
  }

  private starColor(distance: number): RGB {
    const place = clamp(distance / 0x1000, 0, 1) * 2;
    return place < 1 ? mix(this.nearStar, MIDDLE_STAR, place) : mix(MIDDLE_STAR, FAR_STAR, place - 1);
  }

  private spot(state: GameState, i: number, alpha: number): Spot | null {
    const object = this.motion.view(i, alpha);
    if (!object) return null;
    return this.project(object, state.viewMode === ViewMode.Aft ? -object.z : object.z);
  }

  private project(object: MovingObject, distance: number): Spot | null {
    const place = projectSmooth(object.x, object.y, distance);
    return place && {
      x: place.column * PIXEL_ASPECT,
      // The middle of a classic row is the line between its two lines
      y: place.row * LINES_PER_ROW + 1,
      distance, object,
    };
  }

  private drawStars(ctx: CanvasRenderingContext2D, state: GameState, spots: (Spot | null)[]): void {
    for (let i = NUM_PLAYER_OBJECTS; i < NUMSPCOBJ_NORM; i++) {
      const spot = spots[i];
      if (!spot) continue;
      const isWarp = state.velocityHi > 0;
      const opacity = clamp((spot.object.age + 1) / (isWarp ? STREAK_FADE_IN : STAR_FADE_IN), 0, 1);
      if (isWarp) {
        this.drawStreak(ctx, spot, this.project(spot.object, spot.distance + TRAIL_LENGTH), opacity);
        continue;
      }
      const near = 1 - clamp(spot.distance / 0x1000, 0, 1);
      ctx.fillStyle = css(this.starColor(spot.distance), opacity);
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, 0.95 + 0.75 * near, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** A line of light that fades towards its far end */
  private drawStreak(ctx: CanvasRenderingContext2D, near: Spot, far: Spot | null, opacity: number): void {
    if (!far) return;
    const color = this.starColor(near.distance / 2);
    const light = ctx.createLinearGradient(near.x, near.y, far.x, far.y);
    light.addColorStop(0, css(mix(color, WHITE, 0.5), opacity));
    light.addColorStop(0.5, css(mix(color, WHITE, 0.2), opacity * 0.7));
    light.addColorStop(1, css(color, 0));
    ctx.strokeStyle = light;
    ctx.lineWidth = 1 + 1.4 * (1 - clamp(near.distance / 0x1200, 0, 1));
    ctx.beginPath();
    ctx.moveTo(near.x, near.y);
    ctx.lineTo(far.x, far.y);
    ctx.stroke();
  }

  /** Objects 17-48: explosion fragments, or star trails during hyperwarp */
  private drawFragments(ctx: CanvasRenderingContext2D, state: GameState, spots: (Spot | null)[]): void {
    const { xVel, yVel, zVel } = state.obj;
    const fragments: Spot[] = [];
    for (let i = FIRST_FRAGMENT; i < MAX_SPACE_OBJECTS; i++) {
      const spot = spots[i];
      if (!spot) continue;
      const isTrail = state.warpState !== 0 && xVel[i] === 0 && yVel[i] === 0 && zVel[i] === 0;
      if (isTrail) this.drawTrail(ctx, spots, i, spot);
      else fragments.push(spot);
    }
    if (fragments.length === 0 || state.explLife === 0) return;

    // All fragments start at one point. One flash there, as 32 glows would add up to a solid ball
    const age = FIRST_EXPL_LIFE - state.explLife;
    const spread = clamp(age / FLASH_STEPS, 0, 1);
    if (spread < 1) {
      const middle = (axis: 'x' | 'y') => fragments.reduce((sum, spot) => sum + spot[axis], 0) / fragments.length;
      const size = 1 - clamp(fragments[0].distance / VANISHING_DISTANCE, 0, 1);
      this.glows.draw(ctx, middle('x'), middle('y'), (4 + 14 * size) * (0.7 + 0.3 * spread), WHITE, 0.9 * (1 - spread));
    }

    const opacity = (state.explLife / 0x80) ** 0.7;
    for (const spot of fragments) {
      const near = 1 - clamp(spot.distance / VANISHING_DISTANCE, 0, 1);
      const radius = 0.6 + 0.9 * near;
      const color = this.starColor(spot.distance / 2);
      this.glows.draw(ctx, spot.x, spot.y, radius * 3, color, opacity * 0.5 * spread);
      ctx.fillStyle = css(mix(color, WHITE, 0.35), opacity);
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Draw a whole trail as one streak, when `i` is its nearest object in view */
  private drawTrail(ctx: CanvasRenderingContext2D, spots: (Spot | null)[], i: number, spot: Spot): void {
    const nearer = spots[nearerSlot(i)];
    if (nearer && isSameTrail(nearer, spot)) return;
    let end = spot;
    for (let slot = fartherSlot(i); slot !== i; slot = fartherSlot(slot)) {
      const next = spots[slot];
      if (!next || !isSameTrail(end, next)) break;
      end = next;
    }
    if (end !== spot) this.drawStreak(ctx, spot, end, 1);
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, state: GameState, i: number, spot: Spot, time: number): void {
    const shape = state.shapeType[i] as ShapeType;
    // The wings of a starbase are part of its centre
    if (shape === ShapeType.StarbaseLeft || shape === ShapeType.StarbaseRight) return;

    const columns = shapeColumns(shape, spot.distance);
    if (shape === ShapeType.HyperwarpMarker) {
      this.drawWarpMarker(ctx, spot);
    } else if (shape === ShapeType.PhotonTorpedo) {
      this.drawTorpedo(ctx, spot, columns, time + i * 37);
    } else {
      const outline = OUTLINES[shape];
      if (!outline) return;
      const color = this.shapeColor(shape, spot, time + i * 37);
      this.drawDistantDot(ctx, spot, columns, color);
      this.drawOutline(ctx, spot, outline, columns / outline.columns, color);
    }
  }

  private shapeColor(shape: ShapeType, spot: Spot, time: number): RGB {
    const brightness = brightnessAt(spot.distance);
    const hue = PLSHAPCOLORTAB[shape] & 0xF0;
    if (shape === ShapeType.ZylonBasestar) {
      // Random colours in the ROM (asm lines 3760-3762), here gliding from one to the next
      const step = Math.floor(time / 12);
      const randomColor = (n: number) => paletteColor(Math.floor(shimmer(n) * 16) << 4, brightness - 2);
      return mix(randomColor(step), randomColor(step + 1), time / 12 - step);
    }
    if (shape === ShapeType.StarbaseCenter) {
      // A starbase runs through all 16 values in the ROM (asm lines 3719-3722), so far away it is
      // brighter than a ship. Here it pulsates once per 64 steps
      return paletteColor(hue, Math.max(STARBASE_BRIGHTNESS, brightness - 3) + 2.5 * Math.sin(time * Math.PI / 32));
    }
    return paletteColor(hue, brightness);
  }

  /** Far away an outline is too thin to be seen. Classic sprites end as a solid dot, and so do these */
  private drawDistantDot(ctx: CanvasRenderingContext2D, { x, y }: Spot, columns: number, color: RGB): void {
    const opacity = clamp(2 - columns, 0, 1);
    if (opacity === 0) return;
    ctx.fillStyle = css(color, opacity);
    ctx.beginPath();
    ctx.arc(x, y, DOT_RADIUS, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawOutline(ctx: CanvasRenderingContext2D, spot: Spot, outline: Outline, size: number, color: RGB): void {
    ctx.save();
    ctx.translate(spot.x, spot.y);
    ctx.scale(size, size);
    const path = outlinePath(outline);
    const fill = ctx.createLinearGradient(0, -8, 0, 8);
    fill.addColorStop(0, css(mix(color, WHITE, 0.1)));
    fill.addColorStop(1, css(mix(color, [0, 0, 0], 0.3)));
    ctx.fillStyle = fill;
    ctx.fill(path);
    if (size > 0.3) {
      ctx.fillStyle = css(mix(color, [0, 0, 0], 0.85));
      for (const o of outline.openings) {
        ctx.beginPath();
        ctx.ellipse(o.x * PIXEL_ASPECT, o.y, o.rx * PIXEL_ASPECT, o.ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.strokeStyle = css(mix(color, WHITE, 0.75));
    ctx.lineWidth = Math.min(0.45, 0.7 * size) / size;
    ctx.stroke(path);
    ctx.restore();
  }

  private drawTorpedo(ctx: CanvasRenderingContext2D, spot: Spot, columns: number, time: number): void {
    const step = Math.floor(time / 4);
    const flicker = shimmer(step) + (shimmer(step + 1) - shimmer(step)) * (time / 4 - step);
    const color = paletteColor(PLSHAPCOLORTAB[ShapeType.PhotonTorpedo], brightnessAt(spot.distance));
    const glow = atariColorToRGB(PLSHAPCOLORTAB[ShapeType.PhotonTorpedo] | 0x08);
    const radius = columns / 2 * PIXEL_ASPECT;
    this.glows.draw(ctx, spot.x, spot.y, radius * (1.9 + 0.25 * flicker), glow, 0.65 + 0.25 * flicker);
    const ball = ctx.createRadialGradient(spot.x, spot.y, 0, spot.x, spot.y, radius);
    ball.addColorStop(0, css(WHITE));
    ball.addColorStop(0.45 + 0.15 * flicker, css(color));
    ball.addColorStop(1, css(mix(color, glow, 0.7)));
    ctx.fillStyle = ball;
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawWarpMarker(ctx: CanvasRenderingContext2D, spot: Spot): void {
    ctx.strokeStyle = css(atariColorToRGB(PLSHAPCOLORTAB[ShapeType.HyperwarpMarker]));
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (const corner of WARP_MARKER) {
      corner.forEach(([x, y], n) => {
        if (n === 0) ctx.moveTo(spot.x + x * PIXEL_ASPECT, spot.y + y);
        else ctx.lineTo(spot.x + x * PIXEL_ASPECT, spot.y + y);
      });
    }
    ctx.stroke();
  }
}
