import { beforeEach, describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';
import { spawnStarbase } from '../../src/game/Docking';
import { PlayerRenderer } from '../../src/display/PlayerRenderer';
import { coordFromSigned } from '../../src/math/PositionVector';
import { PF_LINES, PF_WIDTH } from '../../src/constants';
import { ShapeType, ViewMode } from '../../src/types';

let state: GameState;

beforeEach(() => {
  state = new GameState();
  state.reset();
  state.newVelocity = 0;
  state.galaxyMap[state.currentSector] = 5;
  spawnStarbase(state);
});

function show(x: number, y: number, z: number) {
  state.setX(2, coordFromSigned(x));
  state.setY(2, coordFromSigned(y));
  state.setZ(2, coordFromSigned(z));
  new GameLoop(state).tick();
  const data = new Uint8ClampedArray(PF_WIDTH * PF_LINES * 4);
  new PlayerRenderer().renderPlayers(
    state, { data, width: PF_WIDTH, height: PF_LINES } as unknown as ImageData, 0);
  const painted: [number, number][] = [];
  for (let i = 0; i < PF_WIDTH * PF_LINES; i++) {
    if (data[i * 4 + 3]) painted.push([i % PF_WIDTH, Math.floor(i / PF_WIDTH)]);
  }
  return { painted, color: painted.length ? data[(painted[0][1] * PF_WIDTH + painted[0][0]) * 4] : 0 };
}

describe('starbase on screen (asm lines 3700-3720)', () => {
  it('has wings 8 pixels left and right of its centre', () => {
    show(100, 100, 0x400);
    expect(state.pixelColumn[0]).toBe(state.pixelColumn[2] - 8);
    expect(state.pixelColumn[1]).toBe(state.pixelColumn[2] + 8);
  });

  it('is painted as one shape 24 pixels wide, wings 4 lines below the top', () => {
    const { painted } = show(0, 0, 0x100);
    const cols = painted.map(p => p[0]);
    const left = Math.min(...cols);
    const right = Math.max(...cols);
    expect(right - left).toBeGreaterThan(16);
    expect(right - left).toBeLessThan(24);
    const centre = painted.filter(p => p[0] >= 76 && p[0] < 84).map(p => p[1]);
    const wing = painted.filter(p => p[0] < 76).map(p => p[1]);
    expect(Math.min(...wing) - Math.min(...centre)).toBeGreaterThanOrEqual(4);
    expect(Math.max(...wing)).toBeLessThanOrEqual(Math.max(...centre));
  });

  it('is hidden as a whole behind our ship', () => {
    expect(show(0, 0, -0x400).painted).toEqual([]);
  });

  it('pulsates', () => {
    const colors = new Set<number>();
    for (let f = 0; f < 16; f++) colors.add(show(0, 0, 0x400).color);
    expect(colors.size).toBeGreaterThan(4);
  });
});

describe('classic PLAYERs', () => {
  /** Color at the middle of the view with these PLAYERs there, at 256 KM */
  function paint(...shapes: [slot: number, shape: ShapeType][]): string {
    state.pixelColumn.fill(-1);
    for (const [i, shape] of shapes) {
      state.shapeType[i] = shape;
      state.setZ(i, coordFromSigned(state.viewMode === ViewMode.Aft ? -256 : 256));
      state.pixelColumn[i] = 80;
      state.pixelRow[i] = 48;
    }
    const data = new Uint8ClampedArray(PF_WIDTH * PF_LINES * 4);
    new PlayerRenderer().renderPlayers(
      state, { data, width: PF_WIDTH, height: PF_LINES } as unknown as ImageData, 0);
    const middle = (97 * PF_WIDTH + 80) * 4;
    return Array.from(data.slice(middle, middle + 3)).join();
  }

  it('change hue and brightness at random if they are basestars (asm lines 3760-3762)', () => {
    state.isStarbaseSector = false;
    const colors = new Set<string>();
    const sums: number[] = [];
    for (state.count256 = 0; state.count256 < 200; state.count256++) {
      const color = paint([0, ShapeType.ZylonBasestar]);
      colors.add(color);
      sums.push(color.split(',').reduce((sum, c) => sum + Number(c), 0));
    }
    expect(colors.size).toBeGreaterThan(60); // Of 128: 16 hues with 8 brightnesses
    expect(Math.min(...sums)).toBeLessThan(200);
    expect(Math.max(...sums)).toBeGreaterThan(600);
    state.count256 = 0;
    const fighter = paint([0, ShapeType.ZylonFighter]);
    state.count256 = 1;
    expect(paint([0, ShapeType.ZylonFighter])).toBe(fighter);
  });

  it('cover those with higher numbers, except the transfer vessel in front view (asm 2825-2829, 6022-6039)', () => {
    state.isStarbaseSector = false;
    const [fighter, torpedo] = [paint([0, ShapeType.ZylonFighter]), paint([3, ShapeType.PhotonTorpedo])];
    expect(torpedo).not.toBe(fighter);
    expect(paint([0, ShapeType.ZylonFighter], [3, ShapeType.PhotonTorpedo])).toBe(fighter);

    state.isStarbaseSector = true;
    for (const [view, isVesselInFront] of [[ViewMode.Front, true], [ViewMode.Aft, false]] as const) {
      state.viewMode = view;
      const [torpedoColor, vessel] = [paint([1, ShapeType.PhotonTorpedo]), paint([4, ShapeType.TransferVessel])];
      expect(vessel).not.toBe(torpedoColor);
      expect(paint([1, ShapeType.PhotonTorpedo], [4, ShapeType.TransferVessel])).toBe(isVesselInFront ? vessel : torpedoColor);
    }
  });
});
