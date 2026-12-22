import { beforeEach, describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';
import { spawnStarbase, updateDocking } from '../../src/game/Docking';
import { isEmptyTarget, processHit } from '../../src/game/Combat';
import { abortHyperwarp, engageHyperwarp } from '../../src/game/Hyperwarp';
import { coordFromSigned, coordToSigned } from '../../src/math/PositionVector';
import { seedRandom } from '../../src/math/FixedPoint';
import { DockState, ShapeType, ViewMode } from '../../src/types';

const BASE = 2;
const VESSEL = 4;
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

/** Stop in front of a starbase, with docking conditions met */
function atStarbase(x = 0, y = 10, z = 300) {
  state.galaxyMap[state.currentSector] = 5;
  spawnStarbase(state);
  place(BASE, x, y, z);
}

/** Arrive by hyperwarp in a sector with the given contents */
function arrive(contents: number, sector = 0x35) {
  state.galaxyMap[sector] = contents;
  state.warpState = 0xFF;
  state.warpEnergy = 0;
  state.arrivalSector = sector;
  state.warpArrivalRow = 0x36; // Vicinity mask $0F
  state.velocityLo = 255;
  state.newVelocity = 255;
  loop.tick();
}

const tick = (n: number) => { for (let i = 0; i < n; i++) loop.tick(); };
const energy = () => state.energyHi * 256 + state.energyLo;

describe('starbase sector (asm lines 4839-4873)', () => {
  it('places the starbase ahead, within the vicinity mask', () => {
    arrive(5);
    expect(state.isStarbaseSector).toBe(true);
    expect(Array.from(state.shapeType.slice(0, 3))).toEqual(
      [ShapeType.StarbaseLeft, ShapeType.StarbaseRight, ShapeType.StarbaseCenter]);
    expect(coordToSigned(state.getZ(BASE))).toBeGreaterThanOrEqual(0x7100);
    expect(Math.abs(coordToSigned(state.getX(BASE)))).toBeLessThan(0x1000);
    expect(Math.abs(coordToSigned(state.getY(BASE)))).toBeLessThan(0x1000);
  });

  it('shows the starbase in front while the ship brakes', () => {
    arrive(5);
    let visible = 0;
    for (let f = 0; f < 255; f++) {
      loop.tick();
      if (state.pixelColumn[BASE] >= 0 && state.obj.zHi[BASE] < 0x20) visible++;
    }
    expect(visible).toBeGreaterThan(30);
  });

  it('has no Zylon ships and no Zylon torpedo', () => {
    atStarbase(0, 10, 0x1000);
    tick(600);
    expect(state.shapeType[BASE]).toBe(ShapeType.StarbaseCenter);
    expect(state.shapeType[0]).toBe(ShapeType.StarbaseLeft);
    expect(energy()).toBeGreaterThan(0x9990);
    expect(state.hitBadness).toBe(0);
  });

  it('is left behind on arrival in another sector', () => {
    atStarbase();
    tick(2);
    expect(state.dockState).toBe(DockState.OrbitEstablished);
    engageHyperwarp(state);
    state.velocityLo = 254;
    loop.tick();
    expect(state.warpState).toBe(0xFF);
    expect(state.dockState).toBe(DockState.NotDocked);
    arrive(0);
    expect(state.isStarbaseSector).toBe(false);
    for (const i of [0, 1]) expect(isEmptyTarget(state, i)).toBe(true);
    expect(isEmptyTarget(state, BASE) || state.shapeType[BASE] === ShapeType.Meteor).toBe(true);
  });

  it('is still there after hyperspace is aborted (asm line 4843)', () => {
    atStarbase();
    engageHyperwarp(state);
    state.velocityLo = 254;
    tick(5);
    expect(state.warpState).toBe(0xFF);
    abortHyperwarp(state);
    tick(600);
    expect(state.isStarbaseSector).toBe(true);
    expect(isEmptyTarget(state, BASE)).toBe(false);
    expect(state.shapeType[BASE]).toBe(ShapeType.StarbaseCenter);
    expect(state.galaxyMap[state.currentSector]).toBe(5);
  });

  it('stays when hyperwarp is aborted', () => {
    atStarbase(0, 10, 0x1000);
    engageHyperwarp(state);
    tick(5);
    abortHyperwarp(state);
    tick(5);
    expect(state.isStarbaseSector).toBe(true);
    expect(state.obj.zHi[BASE]).toBeGreaterThan(0);
  });
});

describe('docking conditions (asm lines 6209-6231)', () => {
  const dockStateAt = (x: number, y: number, z: number) => {
    atStarbase(x, y, z);
    state.dockState = DockState.NotDocked;
    loop.tick();
    return state.dockState;
  };

  it('establishes orbit when stopped close to a centred starbase', () => {
    expect(dockStateAt(0, 10, 300)).toBe(DockState.OrbitEstablished);
    expect(dockStateAt(0, 60, 511)).toBe(DockState.OrbitEstablished);
  });

  it('needs the starbase centred, near and in the upper half', () => {
    for (const [x, y, z, why] of [
      [200, 10, 300, 'right'], [-60, 10, 300, 'left'], [0, 100, 300, 'high'],
      [0, 0, 300, 'level'], [0, -10, 300, 'lower half'], [0, 10, 512, 'far'], [0, 10, -300, 'behind'],
    ] as const) {
      expect(dockStateAt(x, y, z), why).toBe(DockState.NotDocked);
    }
  });

  it('needs the ship and its engines stopped', () => {
    atStarbase();
    state.pixelColumn[BASE] = 80;
    state.pixelRow[BASE] = 45;
    for (const [velocity, newVelocity, dockState] of [
      [1, 0, DockState.NotDocked], [0, 1, DockState.NotDocked], [0, 0, DockState.OrbitEstablished],
    ]) {
      state.velocityLo = velocity;
      state.newVelocity = newVelocity;
      updateDocking(state);
      expect(state.dockState).toBe(dockState);
    }
  });

  it('does not work from the Long-Range Scan', () => {
    atStarbase();
    loop.tick();
    state.viewMode = ViewMode.LongRangeScan;
    loop.tick();
    expect(state.dockState).toBe(DockState.NotDocked);
  });

  it('does nothing outside a starbase sector', () => {
    place(BASE, 0, 10, 300);
    loop.tick();
    expect(state.dockState).toBe(DockState.NotDocked);
  });
});

describe('minimum distance (asm lines 6200-6206)', () => {
  it('pushes the starbase back to 32 KM', () => {
    atStarbase(0, 1, 5);
    tick(40);
    expect(coordToSigned(state.getZ(BASE))).toBe(32);
  });

  it('keeps a starbase that passes through z = 0', () => {
    atStarbase(0, 1, 40);
    state.velocityLo = state.newVelocity = 40;
    tick(3);
    expect(coordToSigned(state.getZ(BASE))).toBe(1 - 80);
  });
});

describe('transfer (asm lines 6245-6315)', () => {
  const toVessel = () => {
    atStarbase();
    for (let f = 0; f < 140 && state.dockState !== DockState.ReturnTransferVessel; f++) loop.tick();
  };

  it('launches the vessel once the title line is clear', () => {
    atStarbase();
    tick(10);
    expect(state.dockState).toBe(DockState.OrbitEstablished);
    tick(60); // STANDBY is shown now
    expect(state.dockState).toBe(DockState.OrbitEstablished);
    tick(60);
    expect(state.dockState).toBe(DockState.ReturnTransferVessel);
    expect(state.shapeType[VESSEL]).toBe(ShapeType.TransferVessel);
  });

  it('refuels and repairs when the vessel arrives, then sends it back', () => {
    toVessel();
    state.energyHi = 0x10;
    state.subsystemDamage.fill(2);
    let f = 0;
    for (; f < 700 && state.dockState !== DockState.TransferComplete; f++) loop.tick();
    expect(f).toBeLessThan(700);
    expect(energy()).toBe(0x9999);
    expect(Array.from(state.subsystemDamage)).toEqual([0, 0, 0, 0, 0, 0]);
    const z = coordToSigned(state.getZ(VESSEL));
    tick(100);
    expect(coordToSigned(state.getZ(VESSEL))).toBe(z + 700);
    expect(state.pixelColumn[VESSEL]).toBeGreaterThanOrEqual(0);
    expect(state.dockState).toBe(DockState.TransferComplete);
  });

  it('is aborted when the ship moves', () => {
    toVessel();
    state.energyHi = 0x10;
    state.newVelocity = 1;
    state.titlePhrase = 0xFF;
    loop.tick();
    expect(state.dockState).toBe(DockState.NotDocked);
    expect(state.titlePhrase).toBe(0x1F);
    expect(state.energyHi).toBe(0x10);
  });

  it('is not aborted by moving away afterwards', () => {
    atStarbase();
    state.dockState = DockState.TransferComplete;
    state.newVelocity = 1;
    loop.tick();
    expect(state.dockState).toBe(DockState.NotDocked);
    expect(state.titlePhrase).toBe(0xFF);
  });
});

describe('losing the starbase (asm lines 6181-6197)', () => {
  const expectGone = () => {
    expect(state.isStarbaseSector).toBe(false);
    expect(state.dockState).toBe(DockState.NotDocked);
    expect(state.explLife).toBeGreaterThan(0);
    for (const i of [0, 1, 2]) expect(state.pixelColumn[i]).toBe(-1);
  };

  it('explodes when our ship shoots it', () => {
    atStarbase(0, 10, 0x400);
    loop.tick();
    processHit(state, 1);
    loop.tick();
    expectGone();
    expect(state.killCount).toBe(0);
    expect(state.isGameOver).toBe(false);
  });

  it('explodes when Zylons take it, and they appear', () => {
    atStarbase();
    tick(2);
    state.galaxyMap[state.currentSector] = 2;
    state.count256 = 1;
    loop.tick();
    expectGone();
    tick(12);
    expect(state.obj.zHi[0]).toBeGreaterThan(0);
    expect(state.obj.zHi[1]).toBeGreaterThan(0);
  });
});
