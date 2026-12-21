import { beforeEach, describe, it, expect } from 'vitest';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { titleText } from '../../src/display/TitleLineRenderer';
import { toggleShields } from '../../src/game/Controls';
import { engageHyperwarp } from '../../src/game/Hyperwarp';
import { applyDamage, repairAllSubsystems } from '../../src/game/Damage';
import { checkZylonHit, processPlayerHit } from '../../src/game/Combat';
import { BeepPattern, MissionLevel, HitBadness, SubSystem } from '../../src/types';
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

  describe('severity and messages (asm lines 6775-6829)', () => {
    const newGame = () => {
      const state = new GameState();
      state.reset();
      state.missionLevel = MissionLevel.Commander;
      return state;
    };
    /** Hit until something is damaged, and return which subsystem */
    const hitUntilDamage = (state: GameState) => {
      const before = Array.from(state.subsystemDamage);
      for (let i = 0; i < 500; i++) {
        applyDamage(state);
        const hit = before.findIndex((level, s) => level !== state.subsystemDamage[s]);
        if (hit >= 0) return hit;
      }
      throw new Error('No damage');
    };

    it('only damages with a torpedo that has less than 30 game loops left, however often', () => {
      const state = newGame();
      state.zylonTorpedoLife = 29;
      for (let i = 0; i < 500; i++) applyDamage(state);
      expect(Array.from(state.subsystemDamage)).toEqual([1, 1, 1, 1, 1, 1]);
    });

    it('destroys with a torpedo that has 30 or more left', () => {
      const state = newGame();
      state.zylonTorpedoLife = 30;
      expect(state.subsystemDamage[hitUntilDamage(state)]).toBe(2);
    });

    it('never destroys both the computer and the sector scan', () => {
      for (let i = 0; i < 20; i++) {
        const state = newGame();
        state.zylonTorpedoLife = 60;
        for (let hit = 0; hit < 300; hit++) applyDamage(state);
        expect(Array.from(state.subsystemDamage).sort()).toEqual([1, 2, 2, 2, 2, 2]);
        expect(state.subsystemDamage[SubSystem.Computer] + state.subsystemDamage[SubSystem.SectorScan]).toBe(3);
      }
    });

    it('takes the lifetime of the torpedo that hits', () => {
      const state = newGame();
      let destroyed = 0;
      for (let i = 0; i < 50; i++) {
        state.subsystemDamage.fill(0);
        state.shieldsColor = 0xA0;
        state.zylonTorpedoLife = 40;
        processPlayerHit(state);
        expect(Array.from(state.subsystemDamage)).not.toContain(1);
        if (state.subsystemDamage.includes(2)) destroyed++;
      }
      expect(destroyed).toBeGreaterThan(0);
    });

    it('shows DAMAGE CONTROL and then what is damaged, until repaired', () => {
      const names = ['PHOTONS', 'ENGINES', 'SHIELDS', 'COMPUTER', 'SECTOR SCAN', 'SUB-SPACE RADIO'];
      for (const [life, word] of [[10, 'DAMAGED'], [40, 'DESTROYED']] as const) {
        for (let round = 0; round < 12; round++) {
          const state = newGame();
          const loop = new GameLoop(state);
          state.zylonTorpedoLife = life;
          const subsystem = hitUntilDamage(state);
          state.zylonTorpedoLife = 0;
          expect(state.soundQueue).toEqual([{ type: 'beep', pattern: BeepPattern.DamageReport }]);
          const shown: string[] = [];
          for (let f = 0; f < 600; f++) {
            loop.tick();
            const text = titleText(state);
            if (text !== '' && text !== shown[shown.length - 1]) shown.push(text);
          }
          expect(shown[0]).toBe('DAMAGE CONTROL');
          expect(shown.slice(1, 3).join(' ')).toContain(`${names[subsystem]}`);
          expect(shown.slice(1, 3).join(' ')).toContain(word);
        }
      }
    });

    it('switches a destroyed computer off, but not a damaged one', () => {
      for (const [life, drain] of [[10, 2], [40, 0]]) {
        const state = newGame();
        state.zylonTorpedoLife = life;
        state.drainAttComp = 2;
        for (let i = 0; i < 100 && state.subsystemDamage[SubSystem.Computer] === 0; i++) {
          state.subsystemDamage[SubSystem.SectorScan] = 0; // Without it the computer is never destroyed
          applyDamage(state);
        }
        expect(state.drainAttComp).toBe(drain);
      }
    });
  });

  describe('effects in flight', () => {
    let state: GameState;
    let loop: GameLoop;
    beforeEach(() => {
      state = new GameState();
      state.reset();
      loop = new GameLoop(state);
    });

    it('damaged or destroyed engines make the speed jitter (asm lines 9781-9789)', () => {
      for (const [level, isSteady] of [[0, true], [1, false], [2, false]] as const) {
        state.subsystemDamage[SubSystem.Engines] = level;
        state.velocityLo = state.newVelocity = 32;
        const speeds = new Set<number>();
        for (let f = 0; f < 400; f++) {
          loop.tick();
          speeds.add(state.velocityLo);
          expect(state.velocityLo).toBeLessThanOrEqual(32);
        }
        expect(speeds.size === 1, `level ${level}`).toBe(isSteady);
      }
    });

    it('but not during hyperwarp', () => {
      state.subsystemDamage[SubSystem.Engines] = 1;
      engageHyperwarp(state);
      let last = state.velocityLo;
      while (state.warpState === 0x7F) {
        loop.tick();
        expect(state.velocityLo).toBeGreaterThanOrEqual(last);
        last = state.velocityLo;
      }
    });

    it('damaged shields drop out about 22% of the time (asm lines 8812-8820)', () => {
      state.subsystemDamage[SubSystem.Shields] = 1;
      toggleShields(state);
      let down = 0;
      for (let f = 0; f < 4000; f++) {
        loop.tick();
        if (state.shieldsColor === 0) down++;
      }
      expect(down / 4000).toBeGreaterThan(0.12);
      expect(down / 4000).toBeLessThan(0.32);
    });

    it('intact shields stay up, and destroyed ones never come up but still use energy', () => {
      toggleShields(state);
      for (let f = 0; f < 200; f++) {
        loop.tick();
        expect(state.shieldsColor).toBe(0xA0);
      }
      state.subsystemDamage[SubSystem.Shields] = 2;
      for (let f = 0; f < 4; f++) loop.tick();
      for (let f = 0; f < 200; f++) {
        loop.tick();
        expect(state.shieldsColor).toBe(0);
      }
      expect(state.drainShields).toBe(8);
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
