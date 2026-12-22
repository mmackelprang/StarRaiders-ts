import { beforeEach, describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';
import { checkZylonHit, isEmptyTarget, removeTarget } from '../../src/game/Combat';
import { coordFromSigned } from '../../src/math/PositionVector';
import { seedRandom } from '../../src/math/FixedPoint';
import { MissionLevel, ShapeType } from '../../src/types';

let state: GameState;
let loop: GameLoop;

beforeEach(() => {
  seedRandom(7);
  state = new GameState();
  state.reset();
  state.newVelocity = 0;
  loop = new GameLoop(state);
});

function place(i: number, x: number, y: number, z: number) {
  state.setX(i, coordFromSigned(x));
  state.setY(i, coordFromSigned(y));
  state.setZ(i, coordFromSigned(z));
}

/** Let Zylon ship 0 fire in the next game loop, then remove it */
function fireFrom(x: number, y: number, z: number) {
  state.galaxyMap.fill(0);
  state.galaxyMap[0] = 1; // The mission goes on
  state.shapeType[0] = ShapeType.ZylonFighter;
  place(0, x, y, z);
  state.count256 = 0;
  state.controlledZylon = 1;
  loop.tick();
  expect(state.shapeType[2]).toBe(ShapeType.PhotonTorpedo);
  removeTarget(state, 0);
}

/** Run without the meteors that take the place of a torpedo */
function tick(loops: number) {
  for (let f = 0; f < loops; f++) {
    loop.tick();
    if (state.shapeType[2] !== ShapeType.Meteor) continue;
    state.shapeType[2] = ShapeType.PhotonTorpedo;
    removeTarget(state, 2);
  }
}

describe('Zylon torpedo lifetime (asm lines 5843 and 8829-8837)', () => {
  it('is 62 game loops, then the slot is empty', () => {
    fireFrom(5000, 0, 8000);
    tick(61);
    expect(isEmptyTarget(state, 2)).toBe(false);
    tick(1);
    expect(isEmptyTarget(state, 2)).toBe(true);
    expect(state.pixelColumn[2]).toBe(-1);
  });

  for (const level of [MissionLevel.Novice, MissionLevel.Commander]) {
    it(`never hits later once it missed, level ${level}`, () => {
      state.missionLevel = level;
      fireFrom(6000, 100, 1500);
      tick(4000);
      expect(state.missionResult).toBeNull();
    });
  }

  it('still hits when aimed well', () => {
    fireFrom(0, 0, 3000);
    tick(62);
    expect(state.missionResult?.reason).toBe('destroyed');
  });

  it('is needed for a hit (asm line 3912)', () => {
    place(2, 0, 0, 100);
    expect(checkZylonHit(state)).toBe(false);
    state.zylonTorpedoLife = 1;
    expect(checkZylonHit(state)).toBe(true);
  });

  it('does not count the negative edge of space as close', () => {
    state.zylonTorpedoLife = 62;
    for (const [x, y, z] of [[-65500, 0, 100], [0, -65500, 100], [0, 0, -65500]]) {
      place(2, x, y, z);
      expect(checkZylonHit(state)).toBe(false);
    }
  });
});
