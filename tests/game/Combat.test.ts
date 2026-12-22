import { describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { fireTorpedo, initExplosion, updateExplosion } from '../../src/game/Combat';
import { hitSoon } from '../helpers/Hits';
import { ViewMode, ShapeType } from '../../src/types';
import { POS_SIGN_POS } from '../../src/constants';

describe('Combat', () => {
  describe('fireTorpedo', () => {
    it('fires a torpedo and sets up PLAYER3', () => {
      const state = new GameState();
      state.reset();

      const result = fireTorpedo(state);
      expect(result).toBe(true);
      expect(state.torpedoLife[0]).toBe(255);
      expect(state.shapeType[3]).toBe(ShapeType.PhotonTorpedo);
      expect(state.obj.zVel[3]).toBe(102); // Forward velocity
    });

    it('alternates barrels', () => {
      const state = new GameState();
      state.reset();

      fireTorpedo(state);
      const firstBarrel = state.barrelNr;
      state.torpedoLife[0] = 0; // Clear first torpedo

      fireTorpedo(state);
      expect(state.barrelNr).not.toBe(firstBarrel);
    });

    it('respects 2 torpedo maximum', () => {
      const state = new GameState();
      state.reset();

      fireTorpedo(state);
      state.torpedoLife[0] = 250; // Past throttle threshold
      fireTorpedo(state);
      expect(state.torpedoLife[1]).toBe(255);

      // Third should fail
      state.torpedoLife[0] = 250;
      state.torpedoLife[1] = 250;
      const result = fireTorpedo(state);
      expect(result).toBe(false);
    });

    it('fires backward in Aft view', () => {
      const state = new GameState();
      state.reset();
      state.viewMode = ViewMode.Aft;

      fireTorpedo(state);
      // Negative z-velocity (0x80 | 102 = 0xE6)
      expect(state.obj.zVel[3] & 0x80).toBe(0x80);
    });

    it('refuses to fire when photons destroyed', () => {
      const state = new GameState();
      state.reset();
      state.subsystemDamage[0] = 2; // Photons destroyed

      const result = fireTorpedo(state);
      expect(result).toBe(false);
    });
  });

  describe('collision detection', () => {
    it('detects hit when torpedo and target overlap at same z', () => {
      const state = new GameState();
      state.reset();

      // Place target at known position
      state.obj.zSign[0] = POS_SIGN_POS;
      state.obj.zHi[0] = 0x04;
      state.pixelColumn[0] = 80;
      state.pixelRow[0] = 48;

      // Place torpedo near target
      state.torpedoLife[0] = 100;
      state.obj.zHi[3] = 0x04;
      state.pixelColumn[3] = 82; // Within 8px
      state.pixelRow[3] = 49;

      const hit = hitSoon(state);
      expect(hit).toBe(0);
    });

    it('misses when torpedo is too far away in pixels', () => {
      const state = new GameState();
      state.reset();

      state.obj.zHi[0] = 0x04;
      state.pixelColumn[0] = 80;
      state.pixelRow[0] = 48;

      state.torpedoLife[0] = 100;
      state.obj.zHi[3] = 0x04;
      state.pixelColumn[3] = 100; // More than 8px away
      state.pixelRow[3] = 48;

      const hit = hitSoon(state);
      expect(hit).toBe(-1);
    });
  });

  describe('explosion', () => {
    it('creates 32 fragments', () => {
      const state = new GameState();
      state.reset();
      state.obj.zSign[0] = POS_SIGN_POS;
      state.obj.zHi[0] = 0x10;
      state.pixelColumn[0] = 80;
      state.pixelRow[0] = 48;

      initExplosion(state, 0);

      expect(state.explLife).toBe(128);
      expect(state.maxSpaceObjIndex).toBe(48);

      // Fragments should have random velocities
      let hasNonZeroVel = false;
      for (let i = 17; i <= 48; i++) {
        if (state.obj.xVel[i] !== 0 || state.obj.yVel[i] !== 0) {
          hasNonZeroVel = true;
          break;
        }
      }
      expect(hasNonZeroVel).toBe(true);
    });

    it('cleans up after explosion ends', () => {
      const state = new GameState();
      state.reset();
      state.explLife = 1;
      state.maxSpaceObjIndex = 48;

      updateExplosion(state);

      expect(state.explLife).toBe(0);
      expect(state.maxSpaceObjIndex).toBe(16);
    });

    it('loses a fragment in each of its last loops, and never a star (asm lines 8843-8861)', () => {
      const state = new GameState();
      state.reset();
      initExplosion(state, 0);
      const counts: number[] = [];
      while (state.explLife > 0) {
        updateExplosion(state);
        counts.push(state.maxSpaceObjIndex);
      }
      expect(counts).toHaveLength(128);
      expect(new Set(counts.slice(0, 104))).toEqual(new Set([48]));
      expect(counts.slice(104)).toEqual([...Array.from({ length: 23 }, (_, i) => 48 - i), 16]);

      initExplosion(state, 0);
      state.explLife = 20;
      state.maxSpaceObjIndex = 16; // The end of a warp has cleared the fragments
      updateExplosion(state);
      expect(state.maxSpaceObjIndex).toBe(16);
    });
  });
});
