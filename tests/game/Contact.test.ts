import { beforeEach, describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';
import { checkCollisions, fireTorpedo, removeTarget } from '../../src/game/Combat';
import { drawnShape, notePicture, shapesTouch } from '../../src/game/DrawnShapes';
import { hitSoon } from '../helpers/Hits';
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
  const words = new Uint32Array(data.buffer); // One for each pixel
  new PlayerRenderer().renderPlayers(only, { data, width: PF_WIDTH, height: PF_LINES } as unknown as ImageData, 0);
  const pixels = new Set<number>();
  for (let p = words.findIndex(w => w !== 0); p >= 0 && p < words.length; p++) if (words[p] !== 0) pixels.add(p);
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
        const target = painted(0);
        for (const dx of [-9, -6, -4, -1, 0, 1, 4, 6, 9]) {
          for (let dy = -7; dy <= 7; dy++) {
            putTorpedo(column + dx, row + dy, zHi);
            const torpedo = painted(3);
            const expected = [...torpedo].some(p => target.has(p));
            const a = drawnShape(state, 3);
            const b = drawnShape(state, 0);
            const actual = a !== null && b !== null && shapesTouch(a, b);
            if (actual !== expected) expect.fail(`shape ${shape} z ${zHi} at ${column},${row} offset ${dx},${dy}: ${actual}`);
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
    expect(hitSoon(state)).toBe(-1);
    putTorpedo(80, 48, 0x10);
    expect(hitSoon(state)).toBe(0);
  });

  it('keeps the range rules (asm lines 6996-7000)', () => {
    for (const [target, torpedo, isHit] of [[0x10, 0x0B, false], [0x10, 0x0C, true], [0x02, 0x0B, true], [0x02, 0x0C, false]] as const) {
      put(0, ShapeType.ZylonFighter, 80, 48, target);
      putTorpedo(80, 48, torpedo);
      expect(hitSoon(state) === 0, `${target} ${torpedo}`).toBe(isHit);
    }
  });

  it('takes PLAYER1, then PLAYER2, of several targets (asm lines 6968-6975)', () => {
    for (let i = 0; i < 3; i++) put(i, ShapeType.ZylonFighter, 80, 48, 4);
    for (const expected of [1, 2, 0]) {
      putTorpedo(80, 48, 4);
      expect(hitSoon(state)).toBe(expected);
      state.pixelColumn[expected] = -1;
    }
  });

  it('cannot happen on the Galactic Chart, which shows no ships', () => {
    put(0, ShapeType.ZylonFighter, 80, 48, 4);
    putTorpedo(80, 48, 4);
    state.viewMode = ViewMode.GalacticChart;
    expect(hitSoon(state)).toBe(-1);
  });
});

describe('the sparkle of torpedoes (asm lines 3285, 3302 and 3319)', () => {
  /** Pixels of a near torpedo in many pictures */
  const pictures = (i: number) => Array.from({ length: 400 }, () => { notePicture(state); return painted(i); });

  it('leaves out half of the pixels, others in every picture, but not those of a meteor', () => {
    putTorpedo(80, 48, 1);
    const all = painted(3).size;
    const seen = pictures(3);
    expect(seen.reduce((sum, p) => sum + p.size, 0) / seen.length / all).toBeCloseTo(0.5, 1);
    expect(new Set(seen.map(p => [...p].join())).size).toBeGreaterThan(390);
    expect(new Set(seen.flatMap(p => [...p])).size).toBe(all);

    put(2, ShapeType.Meteor, 40, 48, 1);
    expect(new Set(pictures(2).map(p => p.size)).size).toBe(1);
    state.shapeType[2] = ShapeType.PhotonTorpedo;
    expect(new Set(pictures(2).map(p => p.size)).size).toBeGreaterThan(5);
  });

  it('makes grazing shots miss half of the time, and full ones hardly ever', () => {
    const rate = (column: number, row: number, zHi: number) => {
      let hits = 0;
      for (let n = 0; n < 1000; n++) {
        put(0, ShapeType.ZylonFighter, 80, 48, zHi);
        putTorpedo(column, row, zHi);
        notePicture(state);
        if (checkCollisions(state) === 0) hits++;
      }
      return hits / 1000;
    };
    expect(rate(80, 48, 2)).toBeGreaterThan(0.99);
    // Each pixel that touches is there half of the time
    const seen = new Set<number>();
    for (const [dx, dy] of [-6, -5, -4, -3, 0].flatMap(x => [-3, -2, -1, 0].map(y => [x, y]))) {
      put(0, ShapeType.ZylonFighter, 80, 48, 8);
      putTorpedo(80 + dx, 48 + dy, 8);
      state.torpedoGaps.fill(0xFF);
      const target = painted(0);
      const touching = [...painted(3)].filter(p => target.has(p)).length;
      if (touching > 3 || seen.has(touching)) continue;
      seen.add(touching);
      expect(Math.abs(rate(80 + dx, 48 + dy, 8) - (1 - 0.5 ** touching)), `${touching} pixels`).toBeLessThan(0.08);
    }
    expect(seen).toContain(0);
    expect(seen).toContain(1);
  });

  it('counts what touched in the picture of the last step, at the distance of now', () => {
    put(0, ShapeType.ZylonFighter, 80, 48, 2);
    putTorpedo(80, 48, 2);
    for (let n = 0; n < 40 && state.contact[0] < 0; n++) notePicture(state);
    state.pixelColumn[3] = 120; // They have moved apart since then
    state.obj.zHi[0] = state.obj.zHi[3] = 0x10;
    expect(checkCollisions(state)).toBe(0);

    putTorpedo(80, 48, 2);
    state.obj.zHi[3] = 0x02; // Now too near for a target at $10
    expect(checkCollisions(state)).toBe(-1);

    putTorpedo(80, 48, 0); // As near as a target that is gone, which has distance 0
    removeTarget(state, 0);
    expect(checkCollisions(state)).toBe(-1);
  });

  it('does not show a torpedo that has gone out, so the next one starts without a contact', () => {
    put(0, ShapeType.ZylonFighter, 80, 48, 2);
    putTorpedo(80, 48, 2);
    state.torpedoLife[0] = 0;
    for (let n = 0; n < 40; n++) {
      notePicture(state);
      expect(state.contact[0]).toBe(-1);
    }
  });

  it('does not last into the next mission', () => {
    state.contact = [0, 1];
    state.emptyZ[1] = { sign: 1, hi: 5, lo: 6 };
    state.reset();
    expect(state.contact).toEqual([-1, -1]);
    expect(state.emptyZ[1]).toEqual(new GameState().emptyZ[1]);
  });

  it('is taken by every game step, and forgets a target that is gone', () => {
    put(0, ShapeType.ZylonFighter, 80, 48, 2);
    putTorpedo(80, 48, 2);
    for (let n = 0; n < 40 && state.contact[0] < 0; n++) notePicture(state);
    removeTarget(state, 0);
    new GameLoop(state).tick();
    expect(state.contact).toEqual([-1, -1]);
    const gaps = [...state.torpedoGaps];
    fireTorpedo(state);
    for (let n = 0; n < 30; n++) new GameLoop(state).tick();
    expect([...state.torpedoGaps]).not.toEqual(gaps);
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
