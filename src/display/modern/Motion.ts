/**
 * Smooth motion: positions between the last two game steps, projected with decimals.
 */

import { GameState } from '../../core/GameState';
import { isEmptyTarget, isTorpedoInFlight } from '../../game/Combat';
import { coordToSigned } from '../../math/PositionVector';
import { MAX_SPACE_OBJECTS, NUMSPCOBJ_NORM, NUM_PLAYER_OBJECTS, PF_CENTER_X, PF_CENTER_Y } from '../../constants';
import { ShapeType, ViewMode } from '../../types';

/** Fastest a PLAYER moves by itself, in KM per step along one axis */
const MAX_OWN_SPEED = 127;
/** Rotation moves a coordinate by 1/64 of another one, and a little rounding (ROTATE, asm 9200 on) */
const ROTATION_DIVISOR = 64;
const ROTATION_SLACK = 8;
/** More than a star trail or fragment moves in a step. A greater distance means that its position wrapped around */
const MAX_FRAGMENT_STEP = 0x2000;
/** The chart markers move by 1 a step. A greater distance is a new destination or a wrap-around */
const MAX_MARKER_STEP = 4;

export interface MovingObject {
  x: number;
  y: number;
  z: number;
  /** Not blended: it was not there, or somewhere else, one step ago */
  isNew: boolean;
  /**
   * Game steps since it was new. Stands still while the game is paused. Infinite for an
   * object that was already there when the view opened
   */
  age: number;
}

export interface ChartPlace { column: number; row: number }

/** What one game step left behind */
class Step {
  readonly position = new Int32Array(MAX_SPACE_OBJECTS * 3);
  readonly exists = new Uint8Array(MAX_SPACE_OBJECTS);
  readonly shape = new Uint8Array(NUM_PLAYER_OBJECTS);
  /** For stars: a step replaces every star that is not on the screen, and leaves it unprojected */
  readonly isRecycled = new Uint8Array(MAX_SPACE_OBJECTS);
  viewMode = ViewMode.Front;
  warpState = 0;
  velocity = 0;
  explLife = 0;
  trailIndex = 0;
  /** Lives of the torpedoes in slots 2-4 */
  torpedoLives = [0, 0, 0];
  /** Column and row of our ship and of the warp destination on the Galactic Chart */
  markers = [0, 0, 0, 0];
  time = 0;

  read(state: GameState): void {
    for (let i = 0; i < MAX_SPACE_OBJECTS; i++) {
      this.position[i * 3] = coordToSigned(state.getX(i));
      this.position[i * 3 + 1] = coordToSigned(state.getY(i));
      this.position[i * 3 + 2] = coordToSigned(state.getZ(i));
      this.exists[i] = exists(state, i) ? 1 : 0;
      if (i < NUM_PLAYER_OBJECTS) this.shape[i] = state.shapeType[i];
      this.isRecycled[i] = state.pixelColumn[i] < 0 ? 1 : 0;
    }
    this.viewMode = state.viewMode;
    this.warpState = state.warpState;
    this.velocity = (state.velocityHi << 8) | state.velocityLo;
    this.explLife = state.explLife;
    this.trailIndex = state.trailIndex;
    this.markers = [state.warpDepartureColumn, state.warpDepartureRow, state.warpArrivalColumn, state.warpArrivalRow];
    this.torpedoLives = [state.zylonTorpedoLife, ...state.torpedoLife];
  }
}

function exists(state: GameState, i: number): boolean {
  if (i > state.maxSpaceObjIndex || isEmptyTarget(state, i)) return false;
  const isTorpedoSlot = i === 3 || i === 4;
  return !isTorpedoSlot || state.shapeType[i] !== ShapeType.PhotonTorpedo || isTorpedoInFlight(state, i - 3);
}

export class Motion {
  private last = new Step();
  private current = new Step();
  private readonly isNew = new Uint8Array(MAX_SPACE_OBJECTS);
  /** time() at which each object was new */
  private readonly bornAt = new Float64Array(MAX_SPACE_OBJECTS);
  private count256 = 0;
  private isFresh = true;

  /** Forget everything, so that nothing is blended with what came before */
  reset(): void {
    this.isFresh = true;
  }

  /** Call once after every game step */
  capture(state: GameState): void {
    [this.last, this.current] = [this.current, this.last];
    const { last, current } = this;
    current.read(state);
    current.time = last.time + ((state.count256 - this.count256) & 0xFF);
    this.count256 = state.count256;

    const isArrival = last.warpState === 0xFF && current.warpState !== 0xFF;
    const isCut = this.isFresh || isArrival || last.viewMode !== current.viewMode;
    if (this.isFresh) last.time = current.time;
    this.isFresh = false;
    for (let i = 0; i < MAX_SPACE_OBJECTS; i++) {
      this.isNew[i] = isCut || !this.isSameObject(i) ? 1 : 0;
      if (this.isNew[i]) this.bornAt[i] = isCut ? -Infinity : current.time;
    }
  }

  /** The game reuses slots. This tells from the state after a step whether it did */
  private isSameObject(i: number): boolean {
    const { last, current } = this;
    if (!last.exists[i] || !current.exists[i]) return false;
    if (current.time === last.time) return true; // Paused
    if (i < NUM_PLAYER_OBJECTS) return this.isSamePlayer(i);
    if (i < NUMSPCOBJ_NORM) return !current.isRecycled[i];

    // Explosions count down from the step they start in
    if (current.explLife > 0 && current.explLife >= last.explLife) return false;
    const p = i * 3;
    if ([p, p + 1, p + 2].some(n => Math.abs(current.position[n] - last.position[n]) > MAX_FRAGMENT_STEP)) return false;
    // A new star trail takes the slots from the old index down to the new one, and wraps around
    const slots = MAX_SPACE_OBJECTS - NUMSPCOBJ_NORM;
    const below = (slot: number) => (last.trailIndex - slot + slots) % slots;
    return below(i) >= below(current.trailIndex);
  }

  /** Ships have no such sign, but a new one starts further away than flight and rotation can take the old one */
  private isSamePlayer(i: number): boolean {
    const { last, current } = this;
    if (last.shape[i] !== current.shape[i]) return false;
    if (i >= 2 && current.torpedoLives[i - 2] > last.torpedoLives[i - 2]) return false;

    const own = MAX_OWN_SPEED + ROTATION_SLACK;
    const p = i * 3;
    const [dx, dy, dz] = [0, 1, 2].map(axis => Math.abs(current.position[p + axis] - last.position[p + axis]));
    const [x, y, z] = [0, 1, 2].map(axis => Math.abs(last.position[p + axis]));
    // Turning sideways and up or down at once rotates twice, the second time with the changed z.
    // Each rotation changes z by 1/64 of an x or y that already has 1/64 of z added
    const turn = (x + y) / ROTATION_DIVISOR + 2 * z / ROTATION_DIVISOR ** 2;
    const sideways = own + (z + turn) / ROTATION_DIVISOR;
    const ship = Math.max(last.velocity, current.velocity);
    return dx <= sideways && dy <= sideways && dz <= own + ship + turn;
  }

  /** Where object i is `alpha` steps after the last but one. Null when there is nothing to see */
  view(i: number, alpha: number): MovingObject | null {
    if (!this.current.exists[i]) return null;
    const isNew = this.isNew[i] === 1;
    const at = (axis: number) => {
      const to = this.current.position[i * 3 + axis];
      if (isNew) return to;
      const from = this.last.position[i * 3 + axis];
      return from + (to - from) * alpha;
    };
    return { x: at(0), y: at(1), z: at(2), isNew, age: Math.max(0, this.time(alpha) - this.bornAt[i]) };
  }

  /** Our ship and the warp destination on the Galactic Chart, 0-127 in both directions */
  chartMarkers(alpha: number): { ship: ChartPlace; target: ChartPlace } {
    const at = (n: number): ChartPlace => {
      const [from, to] = [this.last, this.current].map(step => step.markers.slice(n, n + 2));
      const isJump = from.some((v, axis) => Math.abs(to[axis] - v) > MAX_MARKER_STEP);
      const [column, row] = to.map((v, axis) => (isJump ? v : from[axis] + (v - from[axis]) * alpha));
      return { column, row };
    };
    return { ship: at(0), target: at(2) };
  }

  /** Game steps so far, with decimals. Stands still while the game is paused */
  time(alpha: number): number {
    return this.last.time + (this.current.time - this.last.time) * alpha;
  }
}

/**
 * Pixels from the screen centre: PROJECTION (asm 5125 on) and MAPTO80 with decimals.
 * The classic numbers are rounded down, so on average they are half a pixel nearer the centre.
 */
function pixelsFromCenter(coordinate: number, distance: number): number {
  const pixels = (Math.abs(coordinate) * 128 / distance) * 81 / 256;
  return Math.sign(coordinate) * (pixels - Math.min(pixels, 1) / 2);
}

/**
 * Position in the space view for a point `distance` KM ahead in the direction of view:
 * columns 0-160, rows 0-96. This is within a pixel of the classic position, except nearer than
 * 191 KM, where the classic division is too coarse. Null when it is behind us or beyond what
 * the classic projection can show.
 */
export function projectSmooth(x: number, y: number, distance: number): { column: number; row: number } | null {
  if (distance <= 0) return null;
  if (Math.abs(x) >= 2 * distance || Math.abs(y) >= 2 * distance) return null;
  return {
    column: PF_CENTER_X + pixelsFromCenter(x, distance),
    row: PF_CENTER_Y - pixelsFromCenter(y, distance),
  };
}
