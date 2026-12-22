import { beforeEach, describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';
import { processHit, removeTarget } from '../../src/game/Combat';
import { hitSoon } from '../helpers/Hits';
import { countZylons } from '../../src/game/GalaxyMap';
import { coordFromSigned } from '../../src/math/PositionVector';
import { seedRandom } from '../../src/math/FixedPoint';
import { ShapeType, ViewMode } from '../../src/types';

const START = 0x48;
let state: GameState;
let loop: GameLoop;

beforeEach(() => {
  seedRandom(7);
  state = new GameState();
  state.reset();
  state.newVelocity = 0;
  state.galaxyMap.fill(0);
  state.galaxyMap[0] = 4; // Zylons elsewhere
  loop = new GameLoop(state);
});

/** Put a target ahead and a torpedo of the given age on top of it */
function aim(slot: number, shape: ShapeType, age = 5) {
  for (const i of [slot, 3]) {
    state.setX(i, coordFromSigned(0));
    state.setY(i, coordFromSigned(0));
    state.setZ(i, coordFromSigned(0x400));
  }
  state.shapeType[slot] = shape;
  state.shapeType[3] = ShapeType.PhotonTorpedo;
  state.contact = [slot, -1]; // As the picture of the last step showed it
  state.count256 = 1; // No replacement ship or Zylon torpedo in the next tick
  state.torpedoLife[0] = 255 - age + 1; // The tick ages it by 1 before the collision check
}

const isGone = (slot: number) => state.obj.zHi[slot] === 0 && state.obj.zLo[slot] === 0;

describe('destroying a Zylon ship (asm lines 7022-7064)', () => {
  it('lowers the sector count, scores 6 and counts the kill', () => {
    state.galaxyMap[START] = 1;
    aim(0, ShapeType.ZylonFighter);
    loop.tick();
    expect([state.galaxyMap[START], state.score, state.killCount]).toEqual([0, 6, 1]);
    expect(isGone(0)).toBe(true);
    expect(state.explLife).toBeGreaterThan(0);
    expect(state.isGameOver).toBe(false);
  });

  it('never turns a starbase sector into a Zylon sector', () => {
    state.galaxyMap[START] = 5;
    state.shapeType[0] = ShapeType.ZylonFighter;
    processHit(state, 0);
    expect(state.galaxyMap[START]).toBe(5);
  });

  it('ends the mission in the same tick when it was the last one', () => {
    state.galaxyMap.fill(0);
    state.galaxyMap[START] = 1;
    state.galaxyMap[3] = 5; // Starbases do not count
    aim(0, ShapeType.ZylonFighter);
    loop.tick();
    expect(countZylons(state)).toBe(0);
    expect(state.isGameOver).toBe(true);
  });
});

describe('other targets', () => {
  for (const [name, shape] of [
    ['Zylon torpedo', ShapeType.PhotonTorpedo], ['meteor', ShapeType.Meteor],
  ] as const) {
    it(`a ${name} explodes without a score`, () => {
      state.galaxyMap[START] = 2;
      aim(2, shape);
      loop.tick();
      expect([state.galaxyMap[START], state.score, state.killCount]).toEqual([2, 0, 0]);
      expect(isGone(2)).toBe(true);
      expect(state.explLife).toBeGreaterThan(0);
    });
  }

  it('a basestar survives torpedoes aged 15 game loops or more (asm lines 7004-7018)', () => {
    state.galaxyMap[START] = 2;
    aim(0, ShapeType.ZylonBasestar, 15);
    loop.tick();
    expect(state.killCount).toBe(0);
    expect(isGone(0)).toBe(false);
    expect(state.torpedoLife[0]).toBe(0);
    expect(state.explLife).toBeGreaterThan(0);

    aim(0, ShapeType.ZylonBasestar, 14);
    loop.tick();
    expect(state.killCount).toBe(1);
  });

  it('a fighter does not survive an old torpedo', () => {
    state.galaxyMap[START] = 2;
    aim(0, ShapeType.ZylonFighter, 40);
    loop.tick();
    expect(state.killCount).toBe(1);
  });

  it('your own starbase leaves the chart and costs 3 points, without a kill', () => {
    state.galaxyMap[START] = 5;
    state.isStarbaseSector = true;
    state.score = 1;
    for (const slot of [0, 1, 2]) {
      state.shapeType[slot] = ShapeType.StarbaseLeft - slot;
    }
    processHit(state, 1);
    expect([state.galaxyMap[START], state.score, state.killCount]).toEqual([0, -2, 0]);
    expect(state.isGameOver).toBe(false);
  });
});

describe('replacement ships (asm lines 5639-5682)', () => {
  /** Destroy whatever ships there are until none come back */
  function clearSector(view: ViewMode): number {
    state.viewMode = view;
    for (let f = 0; f < 200; f++) {
      loop.tick();
      const slot = [0, 1].find(i => !isGone(i));
      if (slot !== undefined) processHit(state, slot);
    }
    return state.killCount;
  }

  for (const view of [ViewMode.Front, ViewMode.GalacticChart]) {
    it(`a sector of 4 takes 4 kills in view ${view}`, () => {
      state.galaxyMap[START] = 4;
      expect(clearSector(view)).toBe(4);
      expect(state.galaxyMap[START]).toBe(0);
    });
  }

  it('never shows more ships than the sector holds', () => {
    state.galaxyMap[START] = 1;
    for (let f = 0; f < 50; f++) loop.tick();
    expect([isGone(0), isGone(1)].filter(Boolean)).toHaveLength(1);
  });

  it('arrive ahead of a ship that is still braking', () => {
    state.galaxyMap[START] = 1;
    state.velocityLo = 200;
    for (let f = 0; f < 210; f++) loop.tick();
    expect(state.velocityLo).toBe(0);
    const ship = [0, 1].find(i => !isGone(i))!;
    expect(state.obj.zSign[ship]).toBe(1);
    expect(state.obj.zHi[ship]).toBeGreaterThanOrEqual(0x10);
  });

  it('do not appear during hyperwarp or after the end', () => {
    state.galaxyMap[START] = 4;
    const flags: [string, () => void, () => void][] = [
      ['warp', () => { state.warpState = 0x7F; }, () => { state.warpState = 0; }],
      ['game over', () => { state.isGameOver = true; }, () => { state.isGameOver = false; }],
    ];
    for (const [name, set, clear] of flags) {
      for (const i of [0, 1]) removeTarget(state, i);
      set();
      for (let f = 0; f < 20; f++) loop.tick();
      expect(isGone(0) && isGone(1), name).toBe(true);
      clear();
    }
  });

  it('have random shapes', () => {
    state.galaxyMap[START] = 1;
    const shapes = new Set<number>();
    for (let n = 0; n < 60; n++) {
      for (const i of [0, 1]) removeTarget(state, i);
      for (let f = 0; f < 8; f++) loop.tick();
      shapes.add(state.shapeType[[0, 1].find(i => !isGone(i))!]);
    }
    expect([...shapes].sort()).toEqual(
      [ShapeType.ZylonFighter, ShapeType.ZylonCruiser, ShapeType.ZylonBasestar]);
  });
});

describe('start of a mission (asm lines 8515-8518 and 8576)', () => {
  it('has an empty sector around our ship and starbases only in empty sectors', () => {
    for (let seed = 1; seed < 200; seed++) {
      seedRandom(seed);
      state.reset();
      expect(state.galaxyMap[START]).toBe(0);
      expect(countZylons(state)).toBe(27); // Novice
    }
  });
});

it('checkCollisions records the age of the torpedo', () => {
  aim(0, ShapeType.ZylonFighter, 20);
  state.pixelColumn[0] = state.pixelColumn[3] = 80;
  state.pixelRow[0] = state.pixelRow[3] = 48;
  expect(hitSoon(state)).toBe(0);
  expect(state.hitTorpedoAge).toBe(19);
});
