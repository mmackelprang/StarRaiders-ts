import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Clock } from '../../src/core/Clock';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { Motion, projectSmooth } from '../../src/display/modern/Motion';
import { controlShip } from '../../src/game/Commands';
import { engageHyperwarp } from '../../src/game/Hyperwarp';
import { InputState } from '../../src/input/InputState';
import { initExplosion, isEmptyTarget, removeTarget, updateExplosion } from '../../src/game/Combat';
import { seedRandom } from '../../src/math/FixedPoint';
import { coordFromSigned, coordToSigned } from '../../src/math/PositionVector';
import { projection } from '../../src/math/Projection';
import { MissionLevel, ShapeType, ViewMode } from '../../src/types';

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

  /** What the game does in a step without moving anything */
  const step = () => { state.count256 = (state.count256 + 1) & 0xFF; motion.capture(state); };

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
    step();
    expect(motion.view(0, 0)).toMatchObject({ x: 100, y: -40, z: 1000, isNew: false });
    expect(motion.view(0, 0.5)).toMatchObject({ x: 90, y: -15, z: 990 });
    expect(motion.view(0, 1)).toMatchObject({ x: 80, y: 10, z: 980 });
  });

  const jumps: [string, () => void][] = [
    ['reappears elsewhere in the same slot', () => place(state, 0, -900, 40, 3000)],
    ['changes shape', () => { state.shapeType[0] = ShapeType.ZylonBasestar; }],
    ['is seen from another view', () => { state.viewMode = ViewMode.Aft; }],
    ['starts a new mission', () => motion.reset()],
    ['arrives from a warp', () => { state.warpState = 0xFF; step(); state.warpState = 0; }],
  ];
  it.each(jumps)('does not blend an object that %s', (_, change) => {
    change();
    step();
    const start = motion.view(0, 0)!;
    expect(start.isNew).toBe(true);
    expect(start).toEqual(motion.view(0, 0.9));
  });

  it('stands still while the game is paused', () => {
    place(state, 0, -900, 40, 3000);
    step();
    const shown = [0, 1].map(alpha => motion.view(0, alpha)!.age);
    for (let n = 0; n < 3; n++) motion.capture(state); // A paused game does not count
    expect([0, 0.5, 1].map(alpha => motion.view(0, alpha)!.age)).toEqual([shown[1], shown[1], shown[1]]);
    expect(motion.time(0)).toBe(motion.time(1));
    step();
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

  const VIEWS = [['front', ViewMode.Front], ['aft', ViewMode.Aft]] as const;
  const TURNS = [-1, 0, 1].flatMap(x => [-1, 0, 1].map(y => [x, y])).filter(([x, y]) => x !== 0 || y !== 0);
  const CASES = VIEWS.flatMap(([name, view]) => TURNS.map(([x, y]) => [name, x, y, view] as const));

  it.each(CASES)('tells recycled stars from moving ones in %s view while turning %i,%i', (_, x, y, view) => {
    state.reset();
    state.viewMode = view;
    state.initStars();
    state.velocityLo = state.newVelocity = 43;
    motion.reset();
    motion.capture(state);
    const initStar = vi.spyOn(state, 'initStar');
    const loop = new GameLoop(state);
    let recycled = 0;
    for (let n = 0; n < 400; n++) {
      initStar.mockClear();
      loop.rotateField(x, y);
      loop.tick();
      motion.capture(state);
      const replaced = new Set(initStar.mock.calls.map(([i]) => i));
      recycled += replaced.size;
      for (let i = 5; i < 17; i++) expect(motion.view(i, 0)!.isNew, `star ${i}, step ${n}`).toBe(replaced.has(i));
    }
    expect(recycled).toBeGreaterThan(5);
  });

  it.each(TURNS)('blends ships at any distance while turning %i,%i', (x, y) => {
    const loop = new GameLoop(state);
    for (const [px, py, pz] of [[300, -200, 1000], [-9000, 9000, 20_000], [-25_000, 30_000, 40_000], [20_000, -20_000, -40_000]]) {
      place(state, 0, px, py, pz);
      motion.reset();
      motion.capture(state);
      for (let n = 0; n < 25; n++) {
        loop.rotateField(x, y);
        step();
        expect(motion.view(0, 0)!.isNew, `${px},${py},${pz} step ${n}`).toBe(false);
      }
    }
  });

  it('tells a second explosion and a second torpedo in the same slots from the first', () => {
    initExplosion(state, 0);
    updateExplosion(state);
    state.shapeType[3] = ShapeType.PhotonTorpedo;
    state.torpedoLife[0] = 200;
    place(state, 3, 0, 0, 100);
    step();
    updateExplosion(state);
    state.torpedoLife[0]--;
    step();
    expect(motion.view(20, 0)!.isNew).toBe(false);
    expect(motion.view(3, 0)!.isNew).toBe(false);
    initExplosion(state, 0);
    updateExplosion(state);
    state.torpedoLife[0] = 200;
    step();
    expect(motion.view(20, 0)!.isNew).toBe(true);
    expect(motion.view(3, 0)!.isNew).toBe(true);
  });

  it('knows which trails are new in hyperwarp', () => {
    state.reset();
    state.galaxyMap.fill(0);
    state.warpState = 0x7F;
    state.newVelocity = 0xFF;
    state.velocityLo = 0x60;
    motion.reset();
    motion.capture(state);
    const loop = new GameLoop(state);
    let [newOnes, moving] = [0, 0];
    let before = Array<number>(49).fill(0);
    for (let n = 0; n < 120 && state.warpState !== 0; n++) {
      loop.tick();
      motion.capture(state);
      const z = Array.from({ length: 49 }, (_, i) => (state.obj.zSign[i] ? 0 : -65536) + (state.obj.zHi[i] << 8) + state.obj.zLo[i]);
      for (let i = 17; i <= state.maxSpaceObjIndex; i++) {
        const seen = motion.view(i, 0);
        if (!seen) continue;
        if (seen.isNew) newOnes++; else moving++;
        if (before[i] > 0 && z[i] > before[i]) expect(seen.isNew, `slot ${i}, step ${n}`).toBe(true);
      }
      before = z;
    }
    expect(newOnes).toBeGreaterThanOrEqual(32);
    expect(moving).toBeGreaterThan(newOnes);
  });
});

describe('Clock', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Run refreshes at the given times. Returns the steps and the alpha of each */
  function run(times: number[], start = 0): { steps: number[]; alphas: number[] } {
    let refresh: (now: number) => void = () => {};
    vi.stubGlobal('requestAnimationFrame', (callback: typeof refresh) => { refresh = callback; return 1; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.stubGlobal('performance', { now: () => start });
    const result = { steps: [] as number[], alphas: [] as number[] };
    let count = 0;
    const clock = new Clock();
    clock.start(() => count++, alpha => { result.steps.push(count); result.alphas.push(alpha); count = 0; });
    for (const time of times) refresh(time);
    clock.stop();
    return result;
  }

  /** Refresh times with a jitter that does not add up, as browsers report them */
  const times = (hertz: number, seconds: number, first: number, jitter = 0.15) => Array.from(
    { length: Math.round(hertz * seconds) },
    (_, n) => first + n * 1000 / hertz + (((n * 7919) % 101) / 50 - 1) * jitter);
  const FIRST = [-3, 0, 0.01, 8.2, 16.2, 16.66, 16.67, 17];

  it.each([59.94, 60, 60.06])('runs exactly one step per redraw at %f Hz, however the page loads', hertz => {
    for (const first of FIRST) {
      const { steps } = run(times(hertz, 60, first));
      expect(new Set(steps.slice(2)), `first refresh at ${first}`).toEqual(new Set([1]));
    }
  });

  it('keeps that up when the times of the refreshes jitter by almost half a millisecond', () => {
    for (const first of FIRST) expect(new Set(run(times(60, 60, first, 0.45)).steps.slice(2))).toEqual(new Set([1]));
  });

  it.each([[30, 1], [119.88, 2], [120, 2], [180, 3], [239.76, 4], [240, 4]])('steps evenly at %f Hz', (hertz, refreshes) => {
    for (const first of FIRST) {
      const { steps } = run(times(hertz, 30, first, 0.05)); // Fast displays leave little room for jitter
      const when = steps.flatMap((n, i) => (n > 0 && i > 8 ? [i] : []));
      expect(new Set(when.slice(1).map((n, i) => n - when[i]))).toEqual(new Set([refreshes]));
    }
  });

  it.each([48, 50, 75, 90, 100, 144, 165])('spreads the steps at %i Hz as evenly as it can', hertz => {
    for (const first of FIRST) {
      const steps = run(times(hertz, 30, first)).steps.slice(2);
      const perRedraw = 60 / hertz;
      expect(Math.max(...steps)).toBeLessThanOrEqual(Math.ceil(perRedraw));
      expect(Math.min(...steps)).toBeGreaterThanOrEqual(Math.floor(perRedraw));
    }
  });

  it.each([30, 50, 59.94, 60, 75, 120, 144, 165, 240])('keeps 60 steps a second at %f Hz', hertz => {
    const { steps, alphas } = run(times(hertz, 20, 5));
    expect(Math.abs(steps.reduce((a, b) => a + b) / 20 - 60)).toBeLessThan(0.2);
    expect(steps).toHaveLength(Math.round(hertz * 20));
    expect(alphas.every(alpha => alpha >= 0 && alpha <= 1)).toBe(true);
  });

  it('draws in between steps on a fast display', () => {
    const { alphas } = run(times(240, 1, 0, 0));
    expect(new Set(alphas.slice(8).map(a => Math.round(a * 4)))).toEqual(new Set([0, 1, 2, 3]));
  });

  it('does not make up for a minute in a hidden tab', () => {
    const { steps } = run([16, 33, 60_000]);
    expect(steps[2]).toBeLessThanOrEqual(4);
  });
});

describe('a star trail that wraps around far behind the ship (#23)', () => {
  it('is not blended across the view', () => {
    const state = new GameState();
    const motion = new Motion();
    state.reset();
    state.maxSpaceObjIndex = 48;
    const place = (z: number) => {
      state.setX(20, coordFromSigned(100));
      state.setY(20, coordFromSigned(100));
      state.setZ(20, coordFromSigned(z));
      state.count256 = (state.count256 + 1) & 0xFF;
      motion.capture(state);
    };
    place(-64_800);
    place(-65_300);
    expect(motion.view(20, 0.5)!.z).toBeCloseTo(-65_050);
    place(65_236);
    for (const alpha of [0, 0.5, 1]) expect(motion.view(20, alpha)!.z).toBe(65_236);
  });
});

describe('torpedoes that follow a target', () => {
  it('glide to the hit in every step, both of them, and nothing streaks through the warp afterwards', () => {
    seedRandom(5);
    const state = new GameState();
    state.reset();
    state.newVelocity = 0;
    state.drainAttComp = 2;
    state.galaxyMap.fill(0);
    state.galaxyMap[0] = 1; // The mission goes on
    state.galaxyMap[state.currentSector] = 1;
    const loop = new GameLoop(state);
    const motion = new Motion();
    const input = new InputState();
    let steps = 0;
    const tick = () => {
      state.count256 = 1; // In this step of a cycle no Zylon attacks
      loop.tick();
      state.count256 = ++steps & 0xFF; // Or Motion would take the game for paused
      motion.capture(state);
    };
    for (let i = 0; i < 30; i++) {
      state.shapeType[0] = ShapeType.ZylonFighter;
      for (const [axis, value] of [['setX', 450], ['setY', 400], ['setZ', 2600]] as const) state[axis](0, coordFromSigned(value));
      state.obj.xVel[0] = state.obj.yVel[0] = state.obj.zVel[0] = 0;
      tick();
    }

    const turns = [new Set<number>(), new Set<number>()];
    const flying = [0, 0];
    for (let n = 0; n < 60 && state.killCount === 0; n++) {
      input.trigger = n < 3;
      controlShip(state, loop, input);
      tick();
      for (const torpedo of [0, 1]) {
        const [from, middle, to] = [0, 0.5, 1].map(alpha => motion.view(torpedo + 3, alpha));
        if (!from || !middle || !to) continue;
        if (flying[torpedo]++ > 0) expect(from.isNew, `torpedo ${torpedo}, step ${n}`).toBe(false);
        for (const axis of ['x', 'y', 'z'] as const) expect(middle[axis]).toBeCloseTo((from[axis] + to[axis]) / 2);
        turns[torpedo].add(state.obj.xVel[torpedo + 3]);
      }
    }
    expect(state.killCount).toBe(1);
    expect(Math.min(...flying)).toBeGreaterThan(5);
    for (const speeds of turns) expect(speeds.size).toBeGreaterThan(2); // They did change direction

    // The left torpedo becomes the marker of the warp: it must not fly there
    engageHyperwarp(state);
    let seen = 0;
    for (let n = 0; n < 200; n++) {
      const before = motion.view(3, 1);
      tick();
      const [from, to] = [motion.view(3, 0), motion.view(3, 1)];
      if (!before || !from || !to || to.isNew) continue;
      seen++;
      expect(Math.hypot(to.x - from.x, to.y - from.y), `warp step ${n}`).toBeLessThan(200);
    }
    expect(seen).toBeGreaterThan(100);
  });
});

describe('Zylon ships that fly their patterns', () => {
  it('glide in every step, also past z = 0, and new ships and meteors never streak across the view', () => {
    seedRandom(3);
    const state = new GameState();
    state.reset(MissionLevel.Commander);
    state.newVelocity = 0;
    const loop = new GameLoop(state);
    const motion = new Motion();
    motion.capture(state);
    const z = (i: number) => coordToSigned(state.getZ(i));
    let [glides, crossings, arrivals, meteors] = [0, 0, 0, 0];

    for (let t = 0; t < 12000; t++) {
      state.galaxyMap.fill(0);
      state.galaxyMap[0] = 1;
      state.galaxyMap[state.currentSector] = 2;
      Object.assign(state, { shieldsColor: 0xA0, drainShields: 8, energyHi: 0x99 });
      state.subsystemDamage.fill(0);
      if (t % 700 === 0) removeTarget(state, (t / 700) & 1);
      controlShip(state, loop, Object.assign(new InputState(), { joystickX: (t >> 6) % 3 - 1, joystickY: (t >> 7) % 3 - 1 }));
      const before = [0, 1, 2].map(i => ({ isThere: !isEmptyTarget(state, i), shape: state.shapeType[i], z: z(i) }));
      loop.tick();
      motion.capture(state);
      for (const i of [0, 1]) {
        if (isEmptyTarget(state, i)) continue;
        // The ROM puts new ships at $7100 and beyond, with the velocities of the last one
        const isArrival = !before[i].isThere;
        expect(motion.view(i, 0.5)!.isNew, `ship ${i}, step ${t}`).toBe(isArrival);
        if (isArrival) arrivals++;
        else {
          glides++;
          if (before[i].z < 0 !== z(i) < 0) crossings++;
        }
      }
      const isNewMeteor = state.shapeType[2] === ShapeType.Meteor && !isEmptyTarget(state, 2) && before[2].shape !== ShapeType.Meteor;
      if (isNewMeteor) {
        meteors++;
        expect(motion.view(2, 0.5)!.isNew, `meteor, step ${t}`).toBe(true);
      }
    }
    expect(glides).toBeGreaterThan(20000);
    expect(crossings).toBeGreaterThan(10);
    expect(arrivals).toBeGreaterThan(15);
    expect(meteors).toBeGreaterThan(10);
  });
});
