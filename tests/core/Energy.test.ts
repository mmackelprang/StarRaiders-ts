import { describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';

describe('Energy Drain', () => {
  it('drains energy over time', () => {
    const state = new GameState();
    state.reset();
    const loop = new GameLoop(state);

    const initialHi = state.energyHi;
    const initialLo = state.energyLo;
    expect(initialHi).toBe(0x99);
    expect(initialLo).toBe(0x99);

    // Run 256 frames (life support drain of 1 per frame → ~1 energy unit)
    for (let i = 0; i < 256; i++) {
      loop.tick();
    }

    // Energy should have decreased (at least 1 BCD unit)
    const energyNow = (state.energyHi >> 4) * 1000 + (state.energyHi & 0xF) * 100 +
      (state.energyLo >> 4) * 10 + (state.energyLo & 0xF);
    expect(energyNow).toBeLessThan(9999);
    expect(energyNow).toBeGreaterThan(9990); // ~1 unit per 256 frames
  });

  it('drains faster with shields on', () => {
    const state = new GameState();
    state.reset();
    const loop = new GameLoop(state);

    state.drainShields = 8; // Shields on

    // Run 256 frames
    for (let i = 0; i < 256; i++) {
      loop.tick();
    }

    // With shields (drain rate 9 total), should lose ~9 energy in 256 frames
    const energyNow = (state.energyHi >> 4) * 1000 + (state.energyHi & 0xF) * 100 +
      (state.energyLo >> 4) * 10 + (state.energyLo & 0xF);
    expect(energyNow).toBeLessThan(9995);
  });

  it('game over when energy reaches 0', () => {
    const state = new GameState();
    state.reset();
    const loop = new GameLoop(state);

    // Set very low energy
    state.energyHi = 0x00;
    state.energyLo = 0x01; // 1 energy unit left

    // Drain it
    for (let i = 0; i < 512; i++) {
      loop.tick();
    }

    expect(state.isGameOver).toBe(true);
    expect(state.energyHi).toBe(0x00);
    expect(state.energyLo).toBe(0x00);
  });
});
