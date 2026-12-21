import { describe, it, expect } from 'vitest';
import { AudioMixer } from '../../src/audio/AudioMixer';
import { SoundEngine } from '../../src/audio/SoundEngine';
import { GameState } from '../../src/core/GameState';

describe('Audio', () => {
  describe('AudioMixer', () => {
    it('converts AUDF to Hz correctly', () => {
      // AUDF=0 → 0 Hz (special case)
      expect(AudioMixer.audfToHz(0)).toBe(0);

      // AUDF=1 → 1789773 / (2 × 2) ≈ 447443 Hz
      const hz1 = AudioMixer.audfToHz(1);
      expect(hz1).toBeCloseTo(447443.25, 0);

      // AUDF=255 → 1789773 / (2 × 256) ≈ 3495.65 Hz
      const hz255 = AudioMixer.audfToHz(255);
      expect(hz255).toBeCloseTo(3495.65, 0);
    });

    it('higher AUDF produces lower frequency', () => {
      const hz10 = AudioMixer.audfToHz(10);
      const hz100 = AudioMixer.audfToHz(100);
      expect(hz10).toBeGreaterThan(hz100);
    });
  });

  describe('SoundEngine', () => {
    it('can be constructed without AudioContext', () => {
      const engine = new SoundEngine();
      expect(engine).toBeTruthy();
    });

    it('update does not throw without init', () => {
      const engine = new SoundEngine();
      const state = new GameState();
      state.reset();

      // Should not throw even without audio context
      expect(() => engine.update(state)).not.toThrow();
    });
  });
});
