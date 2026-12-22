import { beforeEach, describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';
import { checkCollisions, fireTorpedo, removeTarget } from '../../src/game/Combat';
import { drawnShape, shapesTouch } from '../../src/game/DrawnShapes';
import { PlayerRenderer } from '../../src/display/PlayerRenderer';
import { coordFromSigned } from '../../src/math/PositionVector';
import { PF_LINES, PF_WIDTH } from '../../src/constants';
import { ShapeType, ViewMode } from '../../src/types';

let state: GameState;

beforeEach(() => {
  state = new GameState();
  state.reset();
  state.newVelocity = 0;
  state.pixelColumn.fill(-1);
  state.pixelRow.fill(-1);
});

/** Put a PLAYER at a pixel of the front view. Distances are high bytes */
function put(i: number, shape: ShapeType, column: number, row: number, zHi: number): void {
  state.shapeType[i] = shape;
  state.obj.zSign[i] = 1;
  state.obj.zHi[i] = zHi;
  state.pixelColumn[i] = column;
  state.pixelRow[i] = row;
}

function putTorpedo(column: number, row: number, zHi: number, t = 0): void {
  put(t + 3, ShapeType.PhotonTorpedo, column, row, zHi);
  state.torpedoLife[t] = 200;
}

/** Pixels that the renderer paints for one PLAYER */
function painted(i: number): Set<number> {
  const only = Object.assign(new GameState(), state, { pixelColumn: state.pixelColumn.slice() });
  for (let j = 0; j < 5; j++) if (j !== i) only.pixelColumn[j] = -1;
  const data = new Uint8ClampedArray(PF_WIDTH * PF_LINES * 4);
  new PlayerRenderer().renderPlayers(only, { data, width: PF_WIDTH, height: PF_LINES } as unknown as ImageData, 0);
  const pixels = new Set<number>();
  for (let p = 0; p < PF_WIDTH * PF_LINES; p++) if (data[p * 4 + 3]) pixels.add(p);
  return pixels;
}

describe('contact of shapes (asm line 6967)', () => {
  it('agrees with the pixels on screen, near and far and at the edges', () => {
    let touches = 0;
    let misses = 0;
    for (const [column, row] of [[80, 48], [1, 1], [158, 94]]) {
      for (const [shape, zHi] of [
        [ShapeType.ZylonFighter, 2], [ShapeType.ZylonCruiser, 6], [ShapeType.ZylonBasestar, 9], [ShapeType.ZylonFighter, 18],
      ]) {
        put(0, shape, column, row, zHi);
        for (const dx of [-9, -6, -4, -1, 0, 1, 4, 6, 9]) {
          for (let dy = -7; dy <= 7; dy++) {
            putTorpedo(column + dx, row + dy, zHi);
            const torpedo = painted(3);
            const expected = [...painted(0)].some(p => torpedo.has(p));
            const a = drawnShape(state, 3);
            const b = drawnShape(state, 0);
            const actual = a !== null && b !== null && shapesTouch(a, b);
            expect(actual, `shape ${shape} z ${zHi} at ${column},${row} offset ${dx},${dy}`).toBe(expected);
            if (expected) touches++;
            else misses++;
          }
        }
      }
    }
    expect(touches).toBeGreaterThan(50);
    expect(misses).toBeGreaterThan(50);
  });

  it('does not hit a far target that the torpedo passes 2 pixels away', () => {
    put(0, ShapeType.ZylonFighter, 80, 48, 0x10);
    putTorpedo(82, 48, 0x10);
    expect(checkCollisions(state)).toBe(-1);
    putTorpedo(80, 48, 0x10);
    expect(checkCollisions(state)).toBe(0);
  });

  it('keeps the range rules (asm lines 6996-7000)', () => {
    for (const [target, torpedo, isHit] of [[0x10, 0x0B, false], [0x10, 0x0C, true], [0x02, 0x0B, true], [0x02, 0x0C, false]] as const) {
      put(0, ShapeType.ZylonFighter, 80, 48, target);
      putTorpedo(80, 48, torpedo);
      expect(checkCollisions(state) === 0, `${target} ${torpedo}`).toBe(isHit);
    }
  });

  it('takes PLAYER1, then PLAYER2, of several targets (asm lines 6968-6975)', () => {
    for (let i = 0; i < 3; i++) put(i, ShapeType.ZylonFighter, 80, 48, 4);
    for (const expected of [1, 2, 0]) {
      putTorpedo(80, 48, 4);
      expect(checkCollisions(state)).toBe(expected);
      state.pixelColumn[expected] = -1;
    }
  });

  it('cannot happen on the Galactic Chart, which shows no ships', () => {
    put(0, ShapeType.ZylonFighter, 80, 48, 4);
    putTorpedo(80, 48, 4);
    state.viewMode = ViewMode.GalacticChart;
    expect(checkCollisions(state)).toBe(-1);
  });
});

describe('a whole flight', () => {
  /** Fire one torpedo at a still target that stands at a pixel offset from the screen centre */
  function isHit(view: ViewMode, barrel: number, column: number, row: number, z: number): boolean {
    state.reset();
    state.newVelocity = 0;
    state.viewMode = view;
    state.galaxyMap.fill(0);
    state.galaxyMap[0] = 1;
    state.shapeType[0] = ShapeType.ZylonFighter;
    const pixel = (z * 2) / 81; // KM for one pixel at this distance
    const at = (n: number) => Math.round((n + Math.sign(n) / 2) * pixel);
    state.setX(0, coordFromSigned(at(column)));
    state.setY(0, coordFromSigned(-at(row)));
    state.setZ(0, coordFromSigned(view === ViewMode.Aft ? -z : z));
    state.barrelNr = barrel;
    const loop = new GameLoop(state);
    fireTorpedo(state);
    for (let f = 0; f < 90 && state.killCount === 0; f++) {
      for (const v of [state.obj.xVel, state.obj.yVel, state.obj.zVel]) v[0] = 0;
      state.count256 = 4;
      state.controlledZylon = 0; // It is the other ship's turn
      loop.tick();
      removeTarget(state, 2);
    }
    return state.killCount === 1;
  }

  for (const [name, view] of [['Front', ViewMode.Front], ['Aft', ViewMode.Aft]] as const) {
    it(`hits a target 2 pixels below the centre in ${name} view, on the side of the barrel`, () => {
      for (const z of [0x580, 0xA80, 0x1480, 0x1C00]) {
        expect(isHit(view, 0, -2, 2, z), `left, z ${z}`).toBe(true);
        expect(isHit(view, 1, 2, 2, z), `right, z ${z}`).toBe(true);
        expect(isHit(view, 0, 9, 2, z), `9 columns off, z ${z}`).toBe(false);
        expect(isHit(view, 0, -2, -5, z), `5 rows above, z ${z}`).toBe(false);
      }
    });
  }
});
