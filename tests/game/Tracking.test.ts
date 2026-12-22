import { beforeEach, describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';
import { removeTarget } from '../../src/game/Combat';
import { processCommands } from '../../src/game/Commands';
import { spawnStarbase } from '../../src/game/Docking';
import { abortHyperwarp, engageHyperwarp } from '../../src/game/Hyperwarp';
import { updateTracking } from '../../src/game/Tracking';
import { helpGroups } from '../../src/input/KeyBindings';
import { coordFromSigned } from '../../src/math/PositionVector';
import { seedRandom } from '../../src/math/FixedPoint';
import { GameCommand, ShapeType, SubSystem, ViewMode } from '../../src/types';

let state: GameState;
let loop: GameLoop;

beforeEach(() => {
  seedRandom(3);
  state = new GameState();
  state.reset();
  state.newVelocity = 0;
  state.galaxyMap.fill(0);
  state.galaxyMap[0] = 1; // The mission goes on
  loop = new GameLoop(state);
});

function placeZylon(i: number, z = 4000): void {
  state.shapeType[i] = ShapeType.ZylonFighter;
  state.setX(i, coordFromSigned(100));
  state.setY(i, coordFromSigned(100));
  state.setZ(i, coordFromSigned(z));
}

const press = (...commands: GameCommand[]) => processCommands(state, commands);

describe('tracked target (asm lines 3855-3885)', () => {
  beforeEach(() => { state.drainAttComp = 2; });

  it('keeps a live Zylon ship, whichever it is', () => {
    placeZylon(0);
    placeZylon(1);
    updateTracking(state);
    expect(state.plTracked).toBe(0);
    state.plTracked = 1;
    updateTracking(state);
    expect(state.plTracked).toBe(1);
  });

  it('moves on to the other ship when the tracked one is gone, and stays when both are', () => {
    placeZylon(0);
    placeZylon(1);
    updateTracking(state);
    removeTarget(state, 0);
    updateTracking(state);
    expect(state.plTracked).toBe(1);
    removeTarget(state, 1);
    updateTracking(state);
    expect(state.plTracked).toBe(1);
    placeZylon(0); // A replacement
    updateTracking(state);
    expect(state.plTracked).toBe(0);
  });

  it('keeps a target that passes behind us, in every view', () => {
    placeZylon(1, -4000);
    for (const view of [ViewMode.Front, ViewMode.Aft, ViewMode.LongRangeScan, ViewMode.GalacticChart]) {
      state.viewMode = view;
      state.plTracked = 0;
      updateTracking(state);
      expect(state.plTracked).toBe(1);
    }
  });

  it('turns once to the ship that fires, so that M can still leave it', () => {
    placeZylon(0);
    placeZylon(1);
    state.newAttacker = 1;
    updateTracking(state);
    expect(state.plTracked).toBe(1);
    press(GameCommand.ManualTarget);
    updateTracking(state);
    expect(state.plTracked).toBe(0);
  });

  it('chooses nothing by itself while the computer is off or destroyed', () => {
    placeZylon(1);
    state.drainAttComp = 0;
    updateTracking(state);
    expect(state.plTracked).toBe(0);
    state.drainAttComp = 2;
    state.subsystemDamage[SubSystem.Computer] = 2;
    updateTracking(state);
    expect(state.plTracked).toBe(0);
    state.subsystemDamage[SubSystem.Computer] = 1;
    updateTracking(state);
    expect(state.plTracked).toBe(1);
  });
});

describe('M (asm lines 7319-7328)', () => {
  it('switches between the two Zylon ships, also with the computer off', () => {
    placeZylon(0);
    placeZylon(1);
    for (const expected of [1, 0, 1]) {
      press(GameCommand.ManualTarget);
      updateTracking(state);
      expect(state.plTracked).toBe(expected);
    }
  });

  it('is part of the help during a mission', () => {
    const lines = helpGroups('mission', false).flatMap(g => g.lines);
    expect(lines).toContainEqual({ keyLabel: 'M', action: 'TARGET', longAction: 'NEXT TARGET' });
  });
});

describe('other tracked objects', () => {
  it('is the starbase in its sector, and a ship again elsewhere (asm line 6168)', () => {
    state.galaxyMap[state.currentSector] = 5;
    spawnStarbase(state);
    loop.tick();
    expect(state.plTracked).toBe(2);
    press(GameCommand.ManualTarget);
    loop.tick();
    expect(state.plTracked).toBe(2);
  });

  it('is the target marker while we accelerate, then nothing special (asm lines 4750, 4976)', () => {
    engageHyperwarp(state);
    loop.tick();
    expect(state.plTracked).toBe(3);
    for (let i = 0; i < 400 && state.warpState === 0x7F; i++) loop.tick();
    loop.tick();
    expect(state.warpState).toBe(0xFF);
    expect(state.plTracked).toBe(0);
    for (let i = 0; i < 400 && state.warpState !== 0; i++) loop.tick();
    expect(state.plTracked).toBe(0);
  });

  it('leaves the marker when the warp is aborted', () => {
    engageHyperwarp(state);
    loop.tick();
    abortHyperwarp(state);
    loop.tick();
    expect(state.plTracked).toBe(0);
  });
});

describe('firing Zylon ships (asm lines 5640, 5847-5848)', () => {
  /** PLAYERs that launched a torpedo during two rounds of the counter */
  function attackers(): Set<number> {
    const seen = new Set<number>();
    for (let f = 0; f < 512; f++) {
      const before = state.zylonTorpedoLife;
      state.newAttacker = -1;
      loop.tick();
      if (state.zylonTorpedoLife > before && state.shapeType[2] === ShapeType.PhotonTorpedo) seen.add(state.newAttacker);
      state.zylonTorpedoLife = 0; // Never hits us
    }
    return seen;
  }

  it('lets both fire, and a lone ship 1 too', () => {
    state.galaxyMap[state.currentSector] = 2;
    placeZylon(0);
    placeZylon(1, 6000);
    expect(attackers()).toEqual(new Set([0, 1]));
    state.galaxyMap[state.currentSector] = 1;
    removeTarget(state, 0);
    expect(attackers()).toEqual(new Set([1]));
  });

  it('launches from the ship that fires', () => {
    state.galaxyMap[state.currentSector] = 1;
    placeZylon(1, 6000);
    for (let f = 0; f < 256 && state.zylonTorpedoLife === 0; f++) loop.tick();
    expect(state.getZ(2)).toEqual(state.getZ(1));
    expect(state.getX(2)).toEqual(state.getX(1));
  });
});
