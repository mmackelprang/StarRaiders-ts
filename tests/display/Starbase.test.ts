import { beforeEach, describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';
import { spawnStarbase } from '../../src/game/Docking';
import { PlayerRenderer } from '../../src/display/PlayerRenderer';
import { coordFromSigned } from '../../src/math/PositionVector';
import { PF_HEIGHT, PF_WIDTH } from '../../src/constants';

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
  const data = new Uint8ClampedArray(PF_WIDTH * PF_HEIGHT * 4);
  new PlayerRenderer().renderPlayers(
    state, { data, width: PF_WIDTH, height: PF_HEIGHT } as unknown as ImageData, 0);
  const painted: [number, number][] = [];
  for (let i = 0; i < PF_WIDTH * PF_HEIGHT; i++) {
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
