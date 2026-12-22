import { expect, it, vi } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { maneuverZylons } from '../../src/game/Maneuver';
import { ShapeType } from '../../src/types';

const dice: number[] = [];
vi.mock('../../src/math/FixedPoint', async original => {
  const real = await original<typeof import('../../src/math/FixedPoint')>();
  return { ...real, randomByte: () => dice.shift() ?? real.randomByte() };
});

/** How many of all possible new meteors fly at our ship: both high bytes are 0 or $FF (asm lines 6869-6900) */
function hits(xLo: number, yLo: number): number {
  const state = new GameState();
  state.reset();
  state.count256 = 1;
  let count = 0;
  for (let place = 0; place < 1024; place++) {
    state.shapeType[2] = ShapeType.PhotonTorpedo;
    state.zylonTorpedoLife = 0;
    [state.obj.xLo[2], state.obj.yLo[2]] = [xLo, yLo];
    // A meteor comes; its y and x; the signs of y and x
    dice.splice(0, Infinity, 0, place & 15, place >> 4 & 15, place >> 8 & 1, place >> 9);
    maneuverZylons(state);
    expect(state.shapeType[2]).toBe(ShapeType.Meteor);
    expect(dice).toEqual([]);
    if ([state.obj.xHi[2], state.obj.yHi[2]].every(hi => hi === 0 || hi === 0xFF)) count++;
  }
  return count;
}

it('a meteor is on a collision course in 1 of 256 cases, not more (asm lines 9595-9682)', () => {
  expect([[1, 1], [77, 200], [255, 255]].map(([x, y]) => hits(x, y))).toEqual([4, 4, 4]);
  // With low bytes of 0, -256 counts as a hit too, and it is 1 of 114. Hence they must stay random
  expect(hits(0, 0)).toBe(9);
});
