import { beforeEach, describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';
import { checkZylonHit, isEmptyTarget } from '../../src/game/Combat';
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

/** Let Zylon ship 0 fire in the next game loop, then leave it in place or remove it */
function fireFrom(x: number, y: number, z: number, isShipLeft = false) {
  state.galaxyMap.fill(0);
  state.galaxyMap[0] = 1; // The mission goes on
  state.shapeType[0] = ShapeType.ZylonFighter;
  place(0, x, y, z);
  if (isShipLeft) state.galaxyMap[state.currentSector] = 1;
  state.count256 = 0;
  loop.tick();
  if (!isShipLeft) place(0, 0, 0, 0);
}

describe('Zylon torpedo lifetime (asm lines 5843 and 8829-8837)', () => {
  it('is 62 game loops, then the slot is empty', () => {
    fireFrom(5000, 0, 8000);
    for (let f = 0; f < 61; f++) loop.tick();
    expect(isEmptyTarget(state, 2)).toBe(false);
    loop.tick();
    expect(isEmptyTarget(state, 2)).toBe(true);
    expect(state.pixelColumn[2]).toBe(-1);
  });

  for (const level of [MissionLevel.Novice, MissionLevel.Commander]) {
    for (const isShipLeft of [false, true]) {
      it(`never hits later once it missed, level ${level}, ship ${isShipLeft ? 'alive' : 'dead'}`, () => {
        state.missionLevel = level;
        fireFrom(6000, 100, 1500, isShipLeft);
        for (let f = 0; f < 4000; f++) loop.tick();
        expect(state.missionResult).toBeNull();
      });
    }
  }

  it('still hits when aimed well', () => {
    fireFrom(0, 0, 3000);
    for (let f = 0; f < 62; f++) loop.tick();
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
