import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Clock } from '../../src/core/Clock';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { FRAME_MS } from '../../src/constants';
import { Motion, projectSmooth } from '../../src/display/modern/Motion';
import { seedRandom } from '../../src/math/FixedPoint';
import { projection } from '../../src/math/Projection';
import { ShapeType, ViewMode } from '../../src/types';

function place(state: GameState, i: number, x: number, y: number, z: number): void {
  const bytes = (v: number) => ({ sign: v < 0 ? 0 : 1, hi: (v >> 8) & 0xFF, lo: v & 0xFF });
  state.setX(i, bytes(x));
  state.setY(i, bytes(y));
  state.setZ(i, bytes(z));
}

describe('projectSmooth', () => {
  // Nearer than 191 KM the ROM's own rounding (it halves both numbers first) is coarser than a pixel
  it('stays within one classic pixel of the integer projection', () => {
    let compared = 0;
    for (let z = 191; z < 0x2000; z = Math.ceil(z * 1.05)) {
      for (let part = -1.98; part < 2; part += 0.0371) {
        const x = Math.trunc(part * z);
        const offset = projection(Math.abs(x) >> 8, Math.abs(x) & 0xFF, z >> 8, z & 0xFF, 1, ViewMode.Front);
        const spot = projectSmooth(x, x, z);
        if (offset > 80 || !spot) continue;
        const sign = x < 0 ? -1 : 1;
        expect(Math.abs(spot.column - (80 + sign * offset))).toBeLessThanOrEqual(1);
        expect(Math.abs(spot.row - (48 - sign * offset))).toBeLessThanOrEqual(1);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(3000);
  });

  it('shows nothing behind us or far to the side', () => {
    expect(projectSmooth(0, 0, 0)).toBeNull();
    expect(projectSmooth(0, 0, -100)).toBeNull();
    expect(projectSmooth(200, 0, 100)).toBeNull();
  });
});

describe('Motion', () => {
  let state: GameState;
  let motion: Motion;

  beforeEach(() => {
    seedRandom(7);
    state = new GameState();
    motion = new Motion();
    state.shapeType[0] = ShapeType.ZylonFighter;
    place(state, 0, 100, -40, 1000);
    motion.capture(state);
  });

  it('moves evenly between two steps, through zero', () => {
    place(state, 0, 80, 10, 980);
    motion.capture(state);
    expect(motion.view(0, 0)).toMatchObject({ x: 100, y: -40, z: 1000, isNew: false });
    expect(motion.view(0, 0.5)).toMatchObject({ x: 90, y: -15, z: 990 });
    expect(motion.view(0, 1)).toMatchObject({ x: 80, y: 10, z: 980 });
  });

  const jumps: [string, () => void][] = [
    ['reappears elsewhere in the same slot', () => place(state, 0, -900, 40, 3000)],
    ['changes shape', () => { state.shapeType[0] = ShapeType.ZylonBasestar; }],
    ['is seen from another view', () => { state.viewMode = ViewMode.Aft; }],
    ['starts a new mission', () => motion.reset()],
    ['arrives from a warp', () => { state.warpState = 0xFF; motion.capture(state); state.warpState = 0; }],
  ];
  it.each(jumps)('does not blend an object that %s', (_, change) => {
    change();
    motion.capture(state);
    const start = motion.view(0, 0)!;
    expect(start.isNew).toBe(true);
    expect(start).toEqual(motion.view(0, 0.9));
  });

  it('stands still while the game is paused', () => {
    state.count256 = 5;
    place(state, 0, -900, 40, 3000);
    motion.capture(state);
    const shown = [0, 1].map(alpha => motion.view(0, alpha)!.age);
    for (let n = 0; n < 3; n++) motion.capture(state); // A paused game does not count
    expect([0, 0.5, 1].map(alpha => motion.view(0, alpha)!.age)).toEqual([shown[1], shown[1], shown[1]]);
    expect(motion.time(0)).toBe(motion.time(1));
    state.count256 = 6;
    motion.capture(state);
    expect(motion.view(0, 0.5)!.age).toBe(shown[1] + 0.5);
  });

  it('does not show an object that was removed, or an unfired torpedo', () => {
    place(state, 0, 0, 0, 0);
    motion.capture(state);
    expect(motion.view(0, 0.5)).toBeNull();
    state.shapeType[3] = ShapeType.PhotonTorpedo;
    state.torpedoLife[0] = 0;
    motion.capture(state);
    expect(motion.view(3, 0.5)).toBeNull();
  });

  it('never blends a recycled star across the screen, and blends the others', () => {
    const loop = new GameLoop(state);
    state.velocityLo = state.newVelocity = 43;
    let blended = 0;
    let recycled = 0;
    let before: (readonly [number, number, number])[] = [];
    motion.reset();
    for (let n = 0; n < 1500; n++) {
      loop.rotateField(n % 300 < 100 ? 1 : 0, n % 400 < 100 ? -1 : 0);
      loop.tick();
      motion.capture(state);
      const now = Array.from({ length: 12 }, (_, i) => {
        const at = motion.view(i + 5, 1)!;
        return [at.x, at.y, at.z] as const;
      });
      for (let i = 0; i < 12 && n > 0; i++) {
        const isNew = motion.view(i + 5, 0)!.isNew;
        const [from, to] = [before[i], now[i]].map(([x, y, z]) => projectSmooth(x, y, z));
        if (isNew) recycled++; else blended++;
        if (from && to && !isNew && before[i][2] > 600) {
          expect(Math.hypot(from.column - to.column, from.row - to.row)).toBeLessThan(12);
        }
      }
      before = now;
    }
    expect(recycled).toBeGreaterThan(5);
    expect(blended).toBeGreaterThan(recycled * 20);
  });
});

describe('Clock', () => {
  it('keeps 60 steps a second and draws on every refresh of any display', () => {
    for (const hertz of [30, 60, 144]) {
      let refresh: (now: number) => void = () => {};
      vi.stubGlobal('requestAnimationFrame', (callback: typeof refresh) => { refresh = callback; return 1; });
      vi.stubGlobal('cancelAnimationFrame', () => {});
      vi.stubGlobal('performance', { now: () => 0 });
      const [steps, alphas]: [number[], number[]] = [[], []];
      const clock = new Clock();
      clock.start(() => steps.push(1), alpha => alphas.push(alpha));
      for (let n = 1; n <= hertz; n++) refresh(n * 1000 / hertz);
      expect(Math.abs(steps.length - 1000 / FRAME_MS)).toBeLessThanOrEqual(1);
      expect(alphas).toHaveLength(hertz);
      expect(alphas.every(alpha => alpha >= 0 && alpha <= 1)).toBe(true);

      steps.length = 0;
      refresh(60_000); // The tab was hidden for a minute
      expect(steps.length).toBeLessThanOrEqual(4);
      clock.stop();
      vi.unstubAllGlobals();
    }
  });
});
