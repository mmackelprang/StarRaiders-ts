import { beforeEach, describe, it, expect } from 'vitest';
import { PF_LINES, PF_WIDTH } from '../../src/constants';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { LongRangeScanRenderer } from '../../src/display/LongRangeScanRenderer';
import { fireTorpedo } from '../../src/game/Combat';
import { processCommands } from '../../src/game/Commands';
import { spawnStarbase } from '../../src/game/Docking';
import { coordFromSigned } from '../../src/math/PositionVector';
import { GameCommand, ShapeType, SubSystem } from '../../src/types';

const SECTOR_SIZE = 65535;
let state: GameState;
let loop: GameLoop;

beforeEach(() => {
  state = new GameState();
  state.reset();
  state.newVelocity = 0;
  state.count256 = 1; // No Zylon torpedo for 127 loops
  state.galaxyMap.fill(0);
  state.galaxyMap[0] = 1;
  processCommands(state, [GameCommand.LongRangeScanView]);
  for (let i = 5; i <= 16; i++) state.setZ(i, coordFromSigned(SECTOR_SIZE)); // Stars out of the picture
  loop = new GameLoop(state);
});

function put(i: number, x: number, z: number, shape = ShapeType.ZylonFighter): void {
  state.shapeType[i] = shape;
  state.setX(i, coordFromSigned(x));
  state.setY(i, coordFromSigned(0x3000));
  state.setZ(i, coordFromSigned(z));
}

/** Lit pixels as "column,line", without our ship */
function lit(): string[] {
  const data = new Uint8ClampedArray(PF_WIDTH * PF_LINES * 4);
  new LongRangeScanRenderer().render(state, { data, width: PF_WIDTH, height: PF_LINES } as unknown as ImageData, 0);
  const pixels: string[] = [];
  for (let p = 0; p < PF_WIDTH * PF_LINES; p++) {
    const [column, line] = [p % PF_WIDTH, Math.floor(p / PF_WIDTH)];
    const isOurShip = Math.abs(column - 80) <= 2 && line >= 96 && line < 106;
    if (data[p * 4 + 3] && !isOurShip) pixels.push(`${column},${line}`);
  }
  return pixels;
}

/** Middle of everything lit */
function middle(): [number, number] {
  const at = lit().map(p => p.split(',').map(Number));
  expect(at.length).toBeGreaterThan(0);
  const mean = (axis: number) => at.reduce((sum, p) => sum + p[axis], 0) / at.length;
  return [mean(0), mean(1)];
}

describe('Long-Range Scan (asm lines 3562-3590, 9480-9515)', () => {
  it('shows a ship ahead in the upper half, and one behind in the lower', () => {
    put(0, 0x4000, 0x6000);
    const [column, line] = middle();
    expect(column).toBeGreaterThan(98);
    expect(column).toBeLessThan(102); // 0x40 of 256 is 20 columns to the right
    expect(line).toBeGreaterThan(30);
    expect(line).toBeLessThan(38); // 0x60 of 256 is 30 rows up

    put(0, -0x4000, -0x6000);
    const [mirrorColumn, mirrorLine] = middle();
    expect(mirrorColumn).toBeLessThan(62);
    expect(mirrorLine).toBeGreaterThan(154);
  });

  it('shows ships, torpedoes, stars and the starbase, but no empty slots', () => {
    expect(lit()).toEqual([]);
    put(0, 0x2000, 0x4000);
    const one = lit().length;
    put(1, -0x2000, 0x4000, ShapeType.ZylonCruiser);
    expect(lit().length).toBe(2 * one);
    put(2, 0x2000, -0x4000, ShapeType.PhotonTorpedo);
    expect(lit().length).toBe(3 * one);
    state.setX(5, coordFromSigned(0x1000));
    state.setZ(5, coordFromSigned(0x2000));
    expect(lit().length).toBe(3 * one + 2);

    fireTorpedo(state);
    put(3, 0x5000, -0x2000, ShapeType.PhotonTorpedo);
    expect(lit().length).toBe(4 * one + 2);
    state.torpedoLife[0] = 0;
    expect(lit().length).toBe(3 * one + 2);
  });

  it('shows a starbase where it is', () => {
    state.galaxyMap[state.currentSector] = 5;
    spawnStarbase(state);
    state.setX(2, coordFromSigned(0));
    state.setZ(2, coordFromSigned(0x7100));
    state.maxSpaceObjIndex = 4; // No stars
    loop.tick();
    const [column, line] = middle();
    expect(Math.abs(column - 80)).toBeLessThan(2);
    expect(line).toBeLessThan(30);
  });

  it('hides what is beyond the edge', () => {
    put(0, 0, 0xF000);
    expect(lit()).toEqual([]);
    put(0, 0, -0xF000);
    expect(lit()).toEqual([]);
  });

  it('changes the colour of ships in every loop, without the random numbers of the game', () => {
    put(0, 0x4000, 0x6000);
    const before = JSON.stringify(state);
    const colors = new Set<string>();
    for (let f = 0; f < 32; f++) {
      const data = new Uint8ClampedArray(PF_WIDTH * PF_LINES * 4);
      state.count256 = f;
      new LongRangeScanRenderer().render(state, { data, width: PF_WIDTH, height: PF_LINES } as unknown as ImageData, 0);
      for (let line = 20; line < 40; line++) for (let c = 98; c < 103; c++) {
        const p = (line * PF_WIDTH + c) * 4;
        if (data[p + 3]) colors.add(data.slice(p, p + 3).join());
      }
    }
    expect(colors.size).toBeGreaterThan(10);
    state.count256 = 1;
    expect(JSON.stringify(state)).toBe(before);
  });

  it('shows false mirror images while damaged, and nothing when destroyed', () => {
    put(0, 0x4000, 0x6000);
    const trueImage = lit().join();
    state.subsystemDamage[SubSystem.SectorScan] = 1;
    const images = new Map<string, number>();
    for (let f = 0; f < 256; f++) {
      state.count256 = f;
      images.set(lit().join(), (images.get(lit().join()) ?? 0) + 1);
    }
    expect(images.size).toBe(2);
    expect(images.get(trueImage)).toBeGreaterThan(90);
    expect(images.get(trueImage)).toBeLessThan(166);
    state.subsystemDamage[SubSystem.SectorScan] = 2;
    expect(lit()).toEqual([]);
  });

  it('follows the game: a ship turns with our ship, stars that leave come back', () => {
    put(0, 0, 0x4000);
    const [before] = middle();
    for (let f = 0; f < 60; f++) { loop.rotateField(1, 0); loop.tick(); }
    expect(Math.abs(state.pixelColumn[0] - before)).toBeGreaterThan(5);
    // One that has just left is placed again at once, and seen after the next step
    const seen = new Set<number>();
    for (let f = 0; f < 3; f++) {
      loop.tick();
      for (let i = 5; i <= 16; i++) if (state.pixelRow[i] >= 0) seen.add(i);
    }
    expect(seen.size).toBe(12);
  });
});
