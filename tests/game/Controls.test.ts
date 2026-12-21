import { beforeEach, describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';
import { DRAINRATETAB, VELOCITYTAB } from '../../src/data/VelocityTables';
import { fireTorpedo } from '../../src/game/Combat';
import { setSpeed, toggleShields } from '../../src/game/Controls';
import { applyDamage, repairAllSubsystems } from '../../src/game/Damage';
import { engageHyperwarp } from '../../src/game/Hyperwarp';
import { MissionLevel, SubSystem } from '../../src/types';

let state: GameState;
let loop: GameLoop;

beforeEach(() => {
  state = new GameState();
  state.reset();
  loop = new GameLoop(state);
});

const energy = () => state.energyHi * 256 + state.energyLo;

/** Fly until the given phase of a long hyperwarp */
function warpUntil(phase: 'acceleration' | 'star trail' | 'hyperspace') {
  state.warpArrivalColumn = 0x04;
  engageHyperwarp(state);
  const isReached = {
    'acceleration': () => state.velocityLo >= 50,
    'star trail': () => state.velocityLo >= 200,
    'hyperspace': () => state.warpState === 0xFF && state.warpEnergy < 40,
  }[phase];
  for (let f = 0; f < 400 && !isReached(); f++) loop.tick();
  expect(isReached()).toBe(true);
}

describe('speed keys', () => {
  it('set speed and energy use', () => {
    setSpeed(state, 7);
    expect([state.newVelocity, state.drainEngines]).toEqual([VELOCITYTAB[7], DRAINRATETAB[7]]);
  });

  for (const phase of ['acceleration', 'star trail', 'hyperspace'] as const) {
    it(`abort hyperwarp for 100 energy units during ${phase} (asm lines 7198-7200 and 4906)`, () => {
      warpUntil(phase);
      const sector = state.currentSector;
      const before = energy();
      setSpeed(state, 9);
      expect(before - energy()).toBe(0x100);
      expect([state.warpState, state.velocityHi, state.newVelocity]).toEqual([0, 0, 0]);
      expect(state.newTitlePhrase).toBe(0x17);

      for (let f = 0; f < 300; f++) loop.tick();
      expect([state.warpState, state.velocityLo, state.currentSector]).toEqual([0, 0, sector]);
      engageHyperwarp(state); // The next one works
      for (let f = 0; f < 900 && state.warpState !== 0; f++) loop.tick();
      expect(state.currentSector).not.toBe(sector);
    });
  }

  it('reach at most speed 5 with destroyed engines, not with damaged ones (asm lines 7202-7206)', () => {
    for (const [damage, key, effective] of [[2, 9, 5], [2, 6, 5], [2, 3, 3], [1, 9, 9]]) {
      state.subsystemDamage[SubSystem.Engines] = damage;
      setSpeed(state, key);
      expect([state.newVelocity, state.drainEngines]).toEqual(
        [VELOCITYTAB[effective], DRAINRATETAB[effective]]);
    }
  });

  it('leave a running hyperwarp alone when the engines are destroyed by a hit', () => {
    state.missionLevel = MissionLevel.Commander;
    engageHyperwarp(state);
    state.zylonTorpedoLife = 60; // Enough to destroy (asm line 6794)
    for (let i = 0; i < 500; i++) applyDamage(state);
    expect(state.subsystemDamage[SubSystem.Engines]).toBe(2);
    expect(state.newVelocity).toBe(255);
  });
});

describe('energy use of the engines', () => {
  it('starts at zero until a speed key is pressed, as in the ROM (asm lines 2877-2890 and 2933)', () => {
    expect([state.newVelocity, state.drainEngines]).toEqual([VELOCITYTAB[6], 0]);
  });
});

describe('trigger', () => {
  for (const phase of ['acceleration', 'star trail', 'hyperspace'] as const) {
    it(`does nothing during ${phase} (asm lines 6503-6504)`, () => {
      warpUntil(phase);
      const before = [energy(), state.warpState, ...state.torpedoLife];
      expect(fireTorpedo(state)).toBe(false);
      expect([energy(), state.warpState, ...state.torpedoLife]).toEqual(before);
    });
  }
});

describe('shields key', () => {
  it('switches shields on and off', () => {
    toggleShields(state);
    expect([state.drainShields, state.shieldsColor, state.newTitlePhrase]).toEqual([8, 0xA0, 0x07]);
    toggleShields(state);
    expect([state.drainShields, state.shieldsColor, state.newTitlePhrase]).toEqual([0, 0, 0x09]);
  });

  it('gives no protection while they are destroyed (asm lines 8808-8825)', () => {
    state.subsystemDamage[SubSystem.Shields] = 2;
    toggleShields(state);
    expect([state.drainShields, state.shieldsColor]).toEqual([8, 0]);
    repairAllSubsystems(state);
    expect(state.shieldsColor).toBe(0xA0);
  });

  it('keeps them off when repaired while switched off', () => {
    state.subsystemDamage[SubSystem.Shields] = 2;
    repairAllSubsystems(state);
    expect(state.shieldsColor).toBe(0);
  });
});
