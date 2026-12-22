import { beforeEach, describe, expect, it } from 'vitest';
import { FRAME, stepWork } from '../../src/core/Pace';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { controlShip, processCommands } from '../../src/game/Commands';
import { initExplosion } from '../../src/game/Combat';
import { InputState } from '../../src/input/InputState';
import { seedRandom } from '../../src/math/FixedPoint';
import { coordFromSigned } from '../../src/math/PositionVector';
import { GameCommand, ViewMode } from '../../src/types';

let state: GameState;

beforeEach(() => {
  seedRandom(7);
  state = new GameState();
  state.reset();
  for (let i = 0; i < 5; i++) state.setZ(i, coordFromSigned(-3000)); // Not in front
});

const frames = () => stepWork(state) / FRAME;

/** Fragments and trails: the slots after the stars */
function addFragments(z = 1000): void {
  state.maxSpaceObjIndex = 48;
  for (let i = 17; i <= 48; i++) state.setZ(i, coordFromSigned(z));
}

describe('work of a game step, measured on the ROM in frames of 1/60 second', () => {
  const steer = (axes: number) => { state.joystickX = axes > 0 ? 1 : 0; state.joystickY = axes > 1 ? -1 : 0; };

  // Averages of the ROM in an emulator, for as many objects ahead of the ship as here
  it.each([
    ['front view', 0, 13, 0.95], ['front view', 1, 13, 1.16], ['front view', 2, 13, 1.36],
    ['front view', 0, 15, 1.09], ['front view', 1, 15, 1.29], ['front view', 2, 16, 1.51],
    ['explosion behind us', 0, 16, 1.83], ['explosion behind us', 1, 15, 2.39], ['explosion behind us', 2, 15, 3.00],
    ['explosion ahead', 0, 48, 3.38], ['explosion ahead', 1, 48, 3.97], ['explosion ahead', 2, 48, 4.56],
  ])('%s, steering on %i axes, %i objects ahead: %f frames', (what, axes, ahead, expected) => {
    if (what !== 'front view') addFragments(what === 'explosion ahead' ? 1000 : -1000);
    const others = Array.from({ length: 5 }, (_, i) => i);
    const stars = what === 'explosion ahead' ? 44 : 12;
    others.forEach(i => state.setZ(i, coordFromSigned(i < ahead - stars ? 3000 : -3000)));
    steer(axes);
    expect(Math.abs(frames() - expected)).toBeLessThan(0.08);
  });

  it.each([
    ['scan', ViewMode.LongRangeScan, 0, false, 0.50, 1.34], ['scan', ViewMode.LongRangeScan, 1, false, 0.71, 1.94],
    ['scan', ViewMode.LongRangeScan, 2, false, 0.91, 2.53], ['chart', ViewMode.GalacticChart, 0, false, 0.54, 1.25],
    ['chart during a warp', ViewMode.GalacticChart, 0, true, 0.26, 0.91],
  ])('%s, steering on %3$i axes: %5$f frames, and %6$f with fragments', (_, view, axes, isWarp, quiet, full) => {
    state.viewMode = view;
    state.warpState = isWarp ? 0x7F : 0;
    steer(axes);
    expect(Math.abs(frames() - quiet)).toBeLessThan(0.05);
    addFragments();
    expect(Math.abs(frames() - full)).toBeLessThan(0.05);
  });

  it('steering is free on the chart, where nothing turns', () => {
    state.viewMode = ViewMode.GalacticChart;
    const still = frames();
    steer(2);
    expect(frames()).toBe(still);
    expect(still).toBeLessThan(1);
  });

  it('only what lies in the direction of view is worked out', () => {
    addFragments();
    const front = frames();
    state.viewMode = ViewMode.Aft;
    expect(frames()).toBeLessThan(front - 1);
  });

  it('does not count the stick after the end of a mission', () => {
    const still = frames();
    steer(2);
    state.isGameOver = true;
    expect(frames()).toBe(still);
  });
});

describe('extra work', () => {
  const workOf = (action: () => void) => { state.work = 0; action(); return state.work / FRAME; };

  it('the start of an explosion takes more than a third of a frame', () => {
    expect(workOf(() => initExplosion(state, 0))).toBeCloseTo(0.375, 1);
  });

  it.each([
    GameCommand.FrontView, GameCommand.AftView, GameCommand.LongRangeScanView, GameCommand.GalacticChartView,
    GameCommand.Shields, GameCommand.Tracking, GameCommand.Computer,
  ])('the picture is drawn anew after command %i, for about 3 frames', command => {
    expect(workOf(() => processCommands(state, [command]))).toBeCloseTo(2.96, 1);
  });

  it('a new message in the title line takes two thirds of a frame, and the end of one nothing', () => {
    const loop = new GameLoop(state);
    const quiet = workOf(() => loop.tick());
    state.newTitlePhrase = 0x07;
    expect(workOf(() => loop.tick()) - quiet).toBeCloseTo(0.66, 1);
    state.titleLifetime = 1;
    expect(workOf(() => loop.tick())).toBeCloseTo(quiet, 1);
  });

  it('a step adds its own work', () => {
    const input = new InputState();
    input.joystickX = 1;
    const loop = new GameLoop(state);
    expect(workOf(() => { controlShip(state, loop, input); loop.tick(); })).toBeGreaterThan(1.1);
    state.isPaused = true;
    expect(workOf(() => loop.tick())).toBe(0);
  });

  it('whole numbers only, like everything that decides the game', () => {
    addFragments();
    state.joystickX = 1;
    expect(Number.isInteger(stepWork(state))).toBe(true);
  });
});
