import { describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { applyDamage, repairAllSubsystems } from '../../src/game/Damage';
import { checkZylonHit, processPlayerHit } from '../../src/game/Combat';
import { MissionLevel, HitBadness } from '../../src/types';
import { POS_SIGN_POS } from '../../src/constants';

describe('Damage', () => {
  describe('applyDamage', () => {
    it('never damages on Novice (prob=0)', () => {
      const state = new GameState();
      state.reset();
      state.missionLevel = MissionLevel.Novice;

      // Run many times — should never damage
      for (let i = 0; i < 100; i++) {
        applyDamage(state);
      }

      const totalDamage = Array.from(state.subsystemDamage).reduce((a, b) => a + b, 0);
      expect(totalDamage).toBe(0);
    });

    it('can damage on Commander (prob=254)', () => {
      const state = new GameState();
      state.reset();
      state.missionLevel = MissionLevel.Commander;

      // Run many times — at least one subsystem should be damaged
      for (let i = 0; i < 50; i++) {
        applyDamage(state);
      }

      const totalDamage = Array.from(state.subsystemDamage).reduce((a, b) => a + b, 0);
      expect(totalDamage).toBeGreaterThan(0);
    });

    it('skips in demo mode', () => {
      const state = new GameState();
      state.reset();
      state.missionLevel = MissionLevel.Commander;
      state.isDemoMode = true;

      for (let i = 0; i < 50; i++) {
        applyDamage(state);
      }

      const totalDamage = Array.from(state.subsystemDamage).reduce((a, b) => a + b, 0);
      expect(totalDamage).toBe(0);
    });
  });

  describe('repairAllSubsystems', () => {
    it('clears all damage', () => {
      const state = new GameState();
      state.reset();
      state.subsystemDamage[0] = 2;
      state.subsystemDamage[2] = 1;
      state.subsystemDamage[4] = 2;

      repairAllSubsystems(state);

      for (let i = 0; i < 6; i++) {
        expect(state.subsystemDamage[i]).toBe(0);
      }
    });
  });

  describe('Zylon torpedo hit', () => {
    it('detects hit when torpedo is close to player', () => {
      const state = new GameState();
      state.reset();
      state.zylonTorpedoLife = 1;
      state.obj.xSign[2] = POS_SIGN_POS;
      state.obj.ySign[2] = POS_SIGN_POS;
      state.obj.zSign[2] = POS_SIGN_POS;
      state.obj.zHi[2] = 0; // Within 256 KM (asm lines 3915-3918)
      state.obj.zLo[2] = 0x50;
      state.obj.xHi[2] = 0;
      state.obj.yHi[2] = 0;

      expect(checkZylonHit(state)).toBe(true);
    });

    it('misses when torpedo is far away', () => {
      const state = new GameState();
      state.reset();
      state.zylonTorpedoLife = 1;
      state.obj.zHi[2] = 0x20;
      state.obj.zLo[2] = 0x50;
      state.obj.xHi[2] = 0;
      state.obj.yHi[2] = 0;

      expect(checkZylonHit(state)).toBe(false);
    });

    it('shields absorb hit when active', () => {
      const state = new GameState();
      state.reset();
      state.shieldsColor = 0xA0; // Shields on
      state.obj.zSign[2] = POS_SIGN_POS;
      state.obj.zHi[2] = 1;
      state.obj.xHi[2] = 0;
      state.obj.yHi[2] = 0;

      processPlayerHit(state);

      expect(state.hitBadness).toBe(HitBadness.ShieldsHit);
      expect(state.isGameOver).toBe(false);
    });

    it('destroys ship when shields are down', () => {
      const state = new GameState();
      state.reset();
      state.shieldsColor = 0; // Shields off
      state.obj.zSign[2] = POS_SIGN_POS;
      state.obj.zHi[2] = 1;
      state.obj.xHi[2] = 0;
      state.obj.yHi[2] = 0;

      processPlayerHit(state);

      expect(state.hitBadness).toBe(HitBadness.Destroyed);
      expect(state.isGameOver).toBe(true);
    });

    it('subtracts 100 energy on hit', () => {
      const state = new GameState();
      state.reset();
      state.shieldsColor = 0xA0;
      state.obj.zSign[2] = POS_SIGN_POS;
      state.obj.zHi[2] = 1;

      const before = 9999; // Starting energy
      processPlayerHit(state);
      const after = (state.energyHi >> 4) * 1000 + (state.energyHi & 0xF) * 100 +
                    (state.energyLo >> 4) * 10 + (state.energyLo & 0xF);

      expect(before - after).toBe(100);
    });
  });
});
