import { describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { updateGalaxyMovement } from '../../src/game/GalaxyMap';
import { GC_SECTORS } from '../../src/constants';

describe('GalaxyMap', () => {
  it('does not move when timer has not expired', () => {
    const state = new GameState();
    state.reset();
    state.clockTimer = 5; // Not at zero

    const mapBefore = new Uint8Array(state.galaxyMap);
    updateGalaxyMovement(state);

    expect(state.galaxyMap).toEqual(mapBefore);
  });

  it('decrements zylon timer when clock ticks', () => {
    const state = new GameState();
    state.reset();
    state.clockTimer = 0;
    const timerBefore = state.zylonUnitTimer;

    updateGalaxyMovement(state);

    expect(state.zylonUnitTimer).toBe(timerBefore - 1);
  });

  it('detects win when all Zylons eliminated', () => {
    const state = new GameState();
    state.reset();
    // Clear all Zylons from map
    for (let i = 0; i < GC_SECTORS; i++) {
      if (state.galaxyMap[i] >= 1 && state.galaxyMap[i] <= 4) {
        state.galaxyMap[i] = 0;
      }
    }
    state.clockTimer = 0;
    state.zylonUnitTimer = 0; // Will go to -1 and trigger movement

    updateGalaxyMovement(state);

    expect(state.isGameOver).toBe(true);
  });

  it('counts Zylons correctly', () => {
    const state = new GameState();
    state.reset();

    // Count total Zylons
    let totalZylons = 0;
    for (let i = 0; i < GC_SECTORS; i++) {
      const val = state.galaxyMap[i];
      if (val >= 1 && val <= 4) totalZylons += val;
    }

    // Should be approximately 48 (initialized with targetZylons=48)
    expect(totalZylons).toBeGreaterThanOrEqual(40);
    expect(totalZylons).toBeLessThanOrEqual(56);
  });
});
