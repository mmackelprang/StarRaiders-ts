import { describe, expect, it } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { toggleGod } from '../../src/game/GodMode';
import { processHit, processPlayerHit } from '../../src/game/Combat';
import { applyDamage } from '../../src/game/Damage';
import { subtractEnergy } from '../../src/game/Energy';
import { updateGalaxyMovement } from '../../src/game/GalaxyMap';
import { seedRandom } from '../../src/math/FixedPoint';
import { POS_SIGN_POS } from '../../src/constants';
import { BeepPattern, HitBadness, MissionLevel, SubSystem } from '../../src/types';

describe('god mode', () => {
  it('toggleGod flips the flag and beeps', () => {
    const state = new GameState();
    expect(state.godMode).toBe(false);
    toggleGod(state);
    expect(state.godMode).toBe(true);
    expect(state.soundQueue).toEqual([{ type: 'beep', pattern: BeepPattern.Acknowledge }]);
    state.soundQueue = [];
    toggleGod(state);
    expect(state.godMode).toBe(false);
    expect(state.soundQueue).toEqual([{ type: 'beep', pattern: BeepPattern.Acknowledge }]);
  });

  it('turning on repairs all subsystems; turning off keeps current damage', () => {
    const state = new GameState();
    state.subsystemDamage[SubSystem.Engines] = 2;
    state.subsystemDamage[SubSystem.Computer] = 1;
    toggleGod(state);
    expect(Array.from(state.subsystemDamage)).toEqual([0, 0, 0, 0, 0, 0]);

    state.subsystemDamage[SubSystem.Shields] = 1;
    toggleGod(state);
    expect(state.godMode).toBe(false);
    expect(state.subsystemDamage[SubSystem.Shields]).toBe(1);
  });

  it('godMode survives state.reset()', () => {
    const state = new GameState();
    toggleGod(state);
    state.reset();
    expect(state.godMode).toBe(true);
  });
});

describe('god mode survival (G1, G2, G3, G6)', () => {
  const newGame = (god: boolean) => {
    seedRandom(1);
    const state = new GameState();
    state.reset();
    state.godMode = god;
    return state;
  };

  it('energy does not fall, even from 0', () => {
    const state = newGame(true);
    state.energyHi = 0x00;
    state.energyLo = 0x00;
    const score = state.score;
    subtractEnergy(state, 100);
    expect(state.isGameOver).toBe(false);
    expect([state.energyHi, state.energyLo]).toEqual([0, 0]);
    expect(state.score).toBe(score);
  });

  it('without god mode, energy below 0 ends the mission', () => {
    const state = newGame(false);
    state.energyHi = 0x00;
    state.energyLo = 0x00;
    subtractEnergy(state, 100);
    expect(state.isGameOver).toBe(true);
  });

  /** A live Zylon torpedo in slot 2, right at our ship */
  const torpedoAtShip = (state: GameState) => {
    state.zylonTorpedoLife = 40;
    state.obj.zSign[2] = POS_SIGN_POS;
    state.obj.zHi[2] = 1;
    state.obj.xHi[2] = 0;
    state.obj.yHi[2] = 0;
  };

  it('hit with shields down neither ends the mission nor costs energy or systems', () => {
    const state = newGame(true);
    state.missionLevel = MissionLevel.Commander;
    torpedoAtShip(state);
    state.shieldsColor = 0;
    const energy = [state.energyHi, state.energyLo];
    processPlayerHit(state);
    expect(state.isGameOver).toBe(false);
    expect([state.energyHi, state.energyLo]).toEqual(energy);
    expect(Array.from(state.subsystemDamage)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(state.hitBadness).toBe(HitBadness.ShieldsHit);
    expect(state.zylonTorpedoLife).toBe(0); // The torpedo is gone
    expect(state.explLife).toBeGreaterThan(0); // and explodes
    expect(state.soundQueue).not.toContainEqual({ type: 'shipDestroyed' });
  });

  it('hit with shields up costs neither energy nor systems', () => {
    const state = newGame(true);
    state.missionLevel = MissionLevel.Commander;
    for (let i = 0; i < 50; i++) {
      torpedoAtShip(state);
      state.shieldsColor = 0xA0;
      processPlayerHit(state);
    }
    expect([state.energyHi, state.energyLo]).toEqual([0x99, 0x99]);
    expect(Array.from(state.subsystemDamage)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(state.hitBadness).toBe(HitBadness.ShieldsHit);
  });

  it('own torpedo on a starbase leaves it on the chart', () => {
    for (const god of [true, false]) {
      const state = newGame(god);
      state.isStarbaseSector = true;
      state.galaxyMap[state.currentSector] = 5;
      state.isTracking = 1;
      const score = state.score;
      processHit(state, 0);
      expect(state.isTracking).toBe(0);
      expect(state.galaxyMap[state.currentSector]).toBe(god ? 5 : 0);
      expect(state.score).toBe(god ? score : score - 3);
    }
  });

  it('a surrounded starbase survives the map turn', () => {
    const BASE = 0x35;
    for (const god of [true, false]) {
      const state = newGame(god);
      state.galaxyMap.fill(0);
      state.galaxyMap[BASE] = 5;
      for (const offset of [-1, 1, -16, 16]) state.galaxyMap[BASE + offset] = 1;
      state.zylonUnitTimer = 0;
      state.clockTimer = 0;
      updateGalaxyMovement(state);
      expect(state.galaxyMap[BASE] === 5).toBe(god);
      expect(state.starbasesDestroyed).toBe(god ? 0 : 1);
      expect(state.newTitlePhrase === 0x15).toBe(!god); // "STARBASE DESTROYED"
    }
  });

  it('applyDamage does nothing', () => {
    const state = newGame(true);
    state.missionLevel = MissionLevel.Commander;
    state.zylonTorpedoLife = 40;
    for (let i = 0; i < 50; i++) applyDamage(state);
    expect(Array.from(state.subsystemDamage)).toEqual([0, 0, 0, 0, 0, 0]);
  });
});
