/**
 * Smooth motion: positions between the last two game steps, projected with decimals.
 */

import { GameState } from '../../core/GameState';
import { isEmptyTarget, isTorpedoInFlight } from '../../game/Combat';
import { coordToSigned } from '../../math/PositionVector';
import { MAX_SPACE_OBJECTS, NUMSPCOBJ_NORM, NUM_PLAYER_OBJECTS, PF_CENTER_X, PF_CENTER_Y } from '../../constants';
import { ShapeType, ViewMode } from '../../types';

/** Fastest an object moves by itself, in KM per step along one axis */
const MAX_OWN_SPEED = 127;
/** Rotation moves a coordinate by 1/64 of another one, and a little rounding (ROTATE, asm 9200 on) */
const ROTATION_DIVISOR = 64;
const ROTATION_SLACK = 8;

export interface MovingObject {
  x: number;
  y: number;
  z: number;
  /** Not blended: it was not there, or somewhere else, one step ago */
  isNew: boolean;
  /** Game steps since it was new. Stands still while the game is paused */
  age: number;
}

/** What one game step left behind */
class Step {
  readonly position = new Int32Array(MAX_SPACE_OBJECTS * 3);
  readonly exists = new Uint8Array(MAX_SPACE_OBJECTS);
  readonly shape = new Uint8Array(NUM_PLAYER_OBJECTS);
  viewMode = ViewMode.Front;
  warpState = 0;
  velocity = 0;
  time = 0;

  read(state: GameState): void {
    for (let i = 0; i < MAX_SPACE_OBJECTS; i++) {
      this.position[i * 3] = coordToSigned(state.getX(i));
      this.position[i * 3 + 1] = coordToSigned(state.getY(i));
      this.position[i * 3 + 2] = coordToSigned(state.getZ(i));
      this.exists[i] = exists(state, i) ? 1 : 0;
      if (i < NUM_PLAYER_OBJECTS) this.shape[i] = state.shapeType[i];
    }
    this.viewMode = state.viewMode;
    this.warpState = state.warpState;
    this.velocity = (state.velocityHi << 8) | state.velocityLo;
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
      if (this.isNew[i]) this.bornAt[i] = current.time;
    }
  }

  /**
   * The game reuses slots without saying so. An object that is further from its last
   * position than flight and rotation can take it in one step must be another one.
   */
  private isSameObject(i: number): boolean {
    const { last, current } = this;
    if (!last.exists[i] || !current.exists[i]) return false;
    if (i < NUM_PLAYER_OBJECTS && last.shape[i] !== current.shape[i]) return false;

    const isStar = i >= NUM_PLAYER_OBJECTS && i < NUMSPCOBJ_NORM; // Stars do not move by themselves
    const own = (isStar ? 0 : MAX_OWN_SPEED) + ROTATION_SLACK;
    const p = i * 3;
    const [dx, dy, dz] = [0, 1, 2].map(axis => Math.abs(current.position[p + axis] - last.position[p + axis]));
    const [x, y, z] = [0, 1, 2].map(axis => Math.abs(last.position[p + axis]));
    const sideways = own + z / ROTATION_DIVISOR;
    const ship = Math.max(last.velocity, current.velocity);
    return dx <= sideways && dy <= sideways && dz <= own + ship + (x + y) / ROTATION_DIVISOR;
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
 * 191 KM, where the classic division is too coarse. Null when it is behind us or beyond what the classic projection can show.
 */
export function projectSmooth(x: number, y: number, distance: number): { column: number; row: number } | null {
  if (distance <= 0) return null;
  if (Math.abs(x) >= 2 * distance || Math.abs(y) >= 2 * distance) return null;
  return {
    column: PF_CENTER_X + pixelsFromCenter(x, distance),
    row: PF_CENTER_Y - pixelsFromCenter(y, distance),
  };
}
