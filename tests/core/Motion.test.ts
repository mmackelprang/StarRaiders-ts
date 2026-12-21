import { describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';
import { ViewMode, ShapeType, DockState, MissionLevel } from '../../src/types';
import { coordFromSigned, coordToSigned } from '../../src/math/PositionVector';
import { spawnZylons, maneuverZylons } from '../../src/game/Maneuver';
import { engageHyperwarp, updateHyperwarp } from '../../src/game/Hyperwarp';
import { checkZylonHit } from '../../src/game/Combat';
import { toggleShields } from '../../src/game/Controls';
import { spawnStarbase } from '../../src/game/Docking';
import { PF_WIDTH, PF_HEIGHT, NEG } from '../../src/constants';
import { seedRandom } from '../../src/math/FixedPoint';

function newGame(speed = 0, viewMode: ViewMode = ViewMode.Front) {
  seedRandom(7);
  const state = new GameState();
  state.reset();
  state.viewMode = viewMode;
  state.initStars();
  state.newVelocity = speed;
  state.velocityLo = speed;
  return { state, loop: new GameLoop(state) };
}

function place(s: GameState, i: number, x: number, y: number, z: number, shape?: ShapeType) {
  s.setX(i, coordFromSigned(x));
  s.setY(i, coordFromSigned(y));
  s.setZ(i, coordFromSigned(z));
  if (shape !== undefined) s.shapeType[i] = shape;
}
const pos = (s: GameState, i: number) =>
  [coordToSigned(s.getX(i)), coordToSigned(s.getY(i)), coordToSigned(s.getZ(i))];
const setVel = (s: GameState, i: number, x: number, y: number, z: number) => {
  s.obj.xVel[i] = x; s.obj.yVel[i] = y; s.obj.zVel[i] = z;
};

describe('ship velocity (asm phase 9)', () => {
  it('moves objects by velocityLo KM per loop, across the origin', () => {
    const { state, loop } = newGame(32);
    place(state, 1, 0, 0, 40, ShapeType.ZylonFighter);
    loop.tick();
    expect(coordToSigned(state.getZ(1))).toBe(8);
    loop.tick();
    expect(coordToSigned(state.getZ(1))).toBe(-24);
  });

  it('adds 256 KM per loop while velocityHi is set', () => {
    const { state, loop } = newGame(32);
    state.velocityHi = 1;
    place(state, 4, 0, 0, 0x4000, ShapeType.TransferVessel);
    loop.tick();
    expect(coordToSigned(state.getZ(4))).toBe(0x4000 - 256 - 32);
  });

  it('skips PLAYERs with torpedo shape, including the Zylon torpedo (bug at $A3C1)', () => {
    const { state, loop } = newGame(32);
    place(state, 2, 0, 0, 0x1000, ShapeType.PhotonTorpedo);
    setVel(state, 2, 0, 0, NEG | 80);
    state.missionLevel = MissionLevel.Novice;
    loop.tick();
    expect(coordToSigned(state.getZ(2))).toBe(0x1000 - 80);
  });
});

describe('object velocity (asm phases 10-11)', () => {
  it('moves the transfer vessel by its own velocity', () => {
    const { state, loop } = newGame();
    place(state, 4, 0, 256, 0x1000, ShapeType.TransferVessel);
    setVel(state, 4, 1, NEG | 1, NEG | 7);
    loop.tick();
    expect(pos(state, 4)).toEqual([1, 255, 0x1000 - 7]);
  });

  it('moves explosion fragments, except y of the last three (bug at $A419)', () => {
    const { state, loop } = newGame();
    state.explLife = 100;
    state.maxSpaceObjIndex = 48;
    for (const i of [17, 45, 46, 48]) { place(state, i, 0, 0, 0x800); setVel(state, i, 5, 5, NEG | 5); }
    loop.tick();
    expect(pos(state, 17)).toEqual([5, 5, 0x7FB]);
    expect(pos(state, 45)).toEqual([5, 5, 0x7FB]);
    expect(pos(state, 46)).toEqual([5, 0, 0x7FB]);
    expect(pos(state, 48)).toEqual([5, 0, 0x7FB]);
  });

  it('does not move stars by a velocity of their own', () => {
    const { state, loop } = newGame();
    place(state, 5, 0x100, 0x100, 0x800);
    setVel(state, 5, 5, 5, 5);
    loop.tick();
    expect(pos(state, 5)).toEqual([0x100, 0x100, 0x800]);
  });

  it('holds PLAYERs at the edge of space instead of wrapping around', () => {
    const { state, loop } = newGame();
    place(state, 4, 65535, -65536, 0x1000, ShapeType.TransferVessel);
    setVel(state, 4, 3, NEG | 3, 0);
    loop.tick();
    const [x, y] = pos(state, 4);
    expect(x).toBe(0xFF02);           // +65538 minus 256
    expect(y).toBe(-65536 + 0xFD);    // -65539 plus 256
  });
});

describe('Zylon torpedo', () => {
  it('reaches our ship and hits it, from either side', () => {
    for (const x of [200, -200]) {
      const { state, loop } = newGame();
      toggleShields(state);
      place(state, 0, x, x, 0x1000, ShapeType.ZylonFighter);
      loop.tick(); // count256 = 0: fires
      const before = state.energyHi;
      let hit = false;
      for (let f = 0; f < 80 && !hit; f++) { loop.tick(); hit = state.energyHi !== before; }
      expect(hit).toBe(true);
    }
  });

  it('homes in at the mission level velocity', () => {
    const { state } = newGame();
    state.missionLevel = MissionLevel.Warrior;
    place(state, 0, 0x400, -0x400, 0x1000, ShapeType.ZylonFighter);
    maneuverZylons(state);
    expect(state.obj.xVel[2]).toBe(NEG | 8);
    expect(state.obj.yVel[2]).toBe(8);
    expect(state.obj.zVel[2]).toBe(NEG | 80);
  });

  it('hits only within -256..+255 KM on every axis', () => {
    const { state } = newGame();
    for (const [p, hit] of [
      [[-256, 255, 255], true], [[-257, 0, 10], false], [[256, 0, 10], false],
      [[0, -300, 10], false], [[0, 0, -200], true], [[0, 0, 256], false],
    ] as const) {
      place(state, 2, p[0], p[1], p[2]);
      state.zylonTorpedoLife = 1;
      expect(checkZylonHit(state), p.join()).toBe(hit);
    }
  });
});

describe('star field', () => {
  const onScreen = (s: GameState, i: number) => s.pixelColumn[i] >= 0 && s.pixelColumn[i] < PF_WIDTH &&
    s.pixelRow[i] >= 0 && s.pixelRow[i] < PF_HEIGHT;

  for (const view of [ViewMode.Front, ViewMode.Aft]) {
    it(`streams continuously in view ${view}`, () => {
      const { state, loop } = newGame(32, view);
      let visible = 0, moves = 0, bigJumps = 0;
      for (let f = 0; f < 600; f++) {
        const c = Array.from(state.pixelColumn), r = Array.from(state.pixelRow);
        const was = c.map((_, i) => f > 0 && onScreen(state, i));
        const z = c.map((_, i) => coordToSigned(state.getZ(i)));
        loop.tick();
        for (let i = 5; i <= 16; i++) {
          if (!onScreen(state, i)) continue;
          visible++;
          if (!was[i] || coordToSigned(state.getZ(i)) !== z[i] - 32) continue;
          moves++;
          if (Math.max(Math.abs(state.pixelColumn[i] - c[i]), Math.abs(state.pixelRow[i] - r[i])) > 12) bigJumps++;
        }
      }
      expect(visible / 600).toBeGreaterThan(6); // of 12 stars
      expect(bigJumps / moves).toBeLessThan(0.01);
    });
  }

  it('replaces stars that leave the screen, also when the ship is stopped', () => {
    const { state, loop } = newGame();
    place(state, 5, 0x7000, 0, 0x100);
    loop.tick();
    expect(Math.abs(coordToSigned(state.getX(5)))).toBeLessThan(0x1000);
    expect(state.obj.zHi[5]).toBe(0x0F);
  });
});

describe('hyperwarp at original speed', () => {
  it('creates trails of 6 stars in a line and turns on warp velocity', () => {
    const { state } = newGame();
    engageHyperwarp(state);
    state.velocityLo = 128;
    updateHyperwarp(state);
    expect(state.velocityHi).toBe(1);
    expect(state.maxSpaceObjIndex).toBe(48);
    for (let j = 0; j < 6; j++) {
      const p = pos(state, 48 - j);
      expect(p[2]).toBe(0x1200 + 80 * (j + 1));
      expect(p.slice(0, 2)).toEqual(pos(state, 48).slice(0, 2));
    }
  });

  it('keeps the target marker at constant distance while it veers', () => {
    const { state, loop } = newGame();
    engageHyperwarp(state);
    setVel(state, 3, 20, 0, 0);
    for (let f = 0; f < 60; f++) loop.tick();
    expect(state.obj.zHi[3]).toBe(0x1F);
    expect(coordToSigned(state.getX(3))).toBe(60 * 20);
  });

  it('arrives with Zylons in front once the ship has stopped, marker gone', () => {
    const { state, loop } = newGame();
    engageHyperwarp(state);
    state.velocityLo = 255;
    state.velocityHi = 1;
    state.warpState = 0xFF;
    state.warpEnergy = 0;
    state.arrivalSector = 3;
    state.galaxyMap[3] = 2;
    loop.tick();
    expect(state.currentSector).toBe(3);
    for (let f = 0; f < 260; f++) loop.tick();
    expect(state.velocityLo).toBe(0);
    for (const i of [0, 1]) {
      const z = coordToSigned(state.getZ(i));
      expect(z).toBeGreaterThan(0x1000);
      expect(z).toBeLessThan(0x3000);
    }
    expect(state.pixelColumn[3]).toBe(-1);
  });
});

describe('docking', () => {
  it('completes the transfer at the vessel\'s real speed', () => {
    const { state, loop } = newGame();
    state.galaxyMap[state.currentSector] = 5;
    spawnStarbase(state);
    place(state, 2, 0, 10, 300);
    state.energyHi = 0x10;
    for (let f = 0; f < 760; f++) loop.tick(); // Including 60 of STANDBY
    expect(state.dockState).toBe(DockState.TransferComplete);
  });
});

describe('Zylon position', () => {
  it('changes in low-byte steps', () => {
    const { state, loop } = newGame();
    state.currentSector = 0;
    state.galaxyMap[0] = 2;
    spawnZylons(state);
    for (let f = 0; f < 100; f++) {
      const p = pos(state, 0);
      loop.tick();
      pos(state, 0).forEach((v, k) => expect(Math.abs(v - p[k])).toBeLessThanOrEqual(7));
    }
  });
});
