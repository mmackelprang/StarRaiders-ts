import { beforeEach, describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';
import { endMission, updateEndScreen } from '../../src/game/Mission';
import { fireTorpedo, processHit, processPlayerHit } from '../../src/game/Combat';
import { applyDamage } from '../../src/game/Damage';
import { subtractEnergy } from '../../src/game/Energy';
import { abortHyperwarp, engageHyperwarp, updateHyperwarp } from '../../src/game/Hyperwarp';
import { updateGalaxyMovement } from '../../src/game/GalaxyMap';
import { spawnStarbase } from '../../src/game/Docking';
import { endScreenLines } from '../../src/display/EndScreenRenderer';
import { coordFromSigned } from '../../src/math/PositionVector';
import { seedRandom } from '../../src/math/FixedPoint';
import { DockState, MissionEndReason, MissionLevel, ShapeType, ViewMode } from '../../src/types';

let state: GameState;
let loop: GameLoop;

beforeEach(() => {
  seedRandom(7);
  state = new GameState();
  state.reset();
  loop = new GameLoop(state);
});

const setEnergy = (hi: number, lo: number) => { state.energyHi = hi; state.energyLo = lo; };
const energy = () => [state.energyHi, state.energyLo];
const tick = (n: number) => { for (let i = 0; i < n; i++) loop.tick(); };

describe('reasons for the end of a mission', () => {
  const lastShip = () => {
    state.galaxyMap.fill(0);
    state.galaxyMap[state.currentSector] = 1;
    state.shapeType[0] = ShapeType.ZylonFighter;
  };

  const paths: [string, MissionEndReason, () => void][] = [
    ['the last ship destroyed', 'complete', () => { lastShip(); processHit(state, 0); }],
    ['no Zylons left on the chart', 'complete', () => {
      state.galaxyMap.fill(0); state.clockTimer = 0; state.zylonUnitTimer = 0;
      updateGalaxyMovement(state);
    }],
    ['a hit without shields', 'destroyed', () => processPlayerHit(state)],
    ['a hit without shields and energy', 'destroyed', () => { setEnergy(0, 0x50); processPlayerHit(state); }],
    ['a hit that uses up the energy', 'energy', () => {
      state.shieldsColor = 0xA0; setEnergy(0, 0x50); processPlayerHit(state);
    }],
    ['firing on the last energy', 'energy', () => { setEnergy(0, 0x05); fireTorpedo(state); }],
    ['flying on the last energy', 'energy', () => { setEnergy(0, 0); tick(256); }],
    ['hyperspace on the last energy', 'energy', () => {
      setEnergy(0, 0x05); state.warpState = 0xFF; state.warpEnergy = 5; updateHyperwarp(state);
    }],
    ['an aborted warp on the last energy', 'energy', () => {
      setEnergy(0, 0x50); engageHyperwarp(state); abortHyperwarp(state);
    }],
  ];
  for (const [name, reason, run] of paths) {
    it(`${name}: ${reason}`, () => {
      run();
      expect(state.missionResult?.reason).toBe(reason);
      expect(state.isGameOver).toBe(true);
    });
  }
});

describe('endMission (asm lines 7434-7493)', () => {
  it('uses the bonus of an aborted mission for zero energy', () => {
    state.missionLevel = MissionLevel.Pilot;
    state.score = 10;
    for (const [reason, total] of [
      ['complete', 86], ['aborted', 70], ['energy', 70], ['destroyed', 60],
    ] as const) {
      state.isGameOver = false;
      endMission(state, reason);
      expect(state.missionResult?.totalScore, reason).toBe(total);
    }
  });

  it('does nothing the second time', () => {
    endMission(state, 'complete');
    const result = { ...state.missionResult };
    state.score = 200;
    endMission(state, 'destroyed');
    expect(state.missionResult).toEqual(result);
  });

  it('shuts down the ship, which then stops', () => {
    state.velocityLo = 60;
    state.shieldsColor = 0xA0;
    state.drainShields = 8;
    state.isPaused = true;
    state.newTitlePhrase = 0x11;
    state.viewMode = ViewMode.GalacticChart;
    endMission(state, 'aborted');
    expect(state.viewMode).toBe(ViewMode.Front);
    tick(61);
    expect(state.velocityLo).toBe(0);
    expect([state.shieldsColor, state.drainShields, state.titlePhrase]).toEqual([0, 0, 0xFF]);
  });

  it('makes firing, warping, hits and damage do nothing', () => {
    state.missionLevel = MissionLevel.Commander;
    endMission(state, 'aborted');
    expect(fireTorpedo(state)).toBe(false);
    engageHyperwarp(state);
    for (let i = 0; i < 50; i++) { processPlayerHit(state); applyDamage(state); }
    tick(1000);
    expect(state.warpState).toBe(0);
    expect(state.missionResult?.reason).toBe('aborted');
    expect(state.subsystemDamage.some(d => d !== 0)).toBe(false);
    expect(energy()).toEqual([0x99, 0x99]);
  });

  for (const velocity of [50, 200, 255]) {
    it(`ends cleanly during hyperwarp at velocity ${velocity}`, () => {
      engageHyperwarp(state);
      state.velocityLo = velocity;
      tick(10);
      endMission(state, 'aborted');
      expect([state.warpState, state.velocityHi, state.maxSpaceObjIndex]).toEqual([0, 0, 16]);
      loop.tick();
      expect(state.pixelColumn[3]).toBe(-1); // No target marker
      tick(300);
      expect(state.velocityLo).toBe(0);
    });
  }

  it('still shows the explosion when our ship is destroyed during hyperwarp', () => {
    engageHyperwarp(state);
    for (const set of ['setX', 'setY', 'setZ'] as const) state[set](2, coordFromSigned(50));
    state.zylonTorpedoLife = 62;
    loop.tick();
    expect(state.missionResult?.reason).toBe('destroyed');
    expect(state.maxSpaceObjIndex).toBe(48);
    expect(state.obj.zHi[17] * 256 + state.obj.zLo[17]).toBeGreaterThan(0);
  });

  it('ends cleanly while docking', () => {
    state.galaxyMap[state.currentSector] = 5;
    spawnStarbase(state);
    state.dockState = DockState.ReturnTransferVessel;
    endMission(state, 'aborted');
    tick(5);
    expect(state.dockState).toBe(DockState.NotDocked);
    expect(state.titlePhrase).toBe(0xFF);
  });
});

describe('a new game after a finished one', () => {
  it('starts like the first one', () => {
    const start = () => {
      const s = new GameState();
      seedRandom(9);
      s.reset();
      return s;
    };
    state.missionLevel = MissionLevel.Commander;
    state.galaxyMap[state.currentSector] = 4;
    state.subsystemDamage.fill(2);
    engageHyperwarp(state);
    tick(400);
    for (let i = 0; i < 9000; i++) loop.tick(); // Long enough to pick a starbase to hunt
    endMission(state, 'destroyed');
    updateEndScreen(state, true);
    tick(10);
    seedRandom(9);
    state.reset();
    state.missionLevel = MissionLevel.Novice;
    expect(state.missionResult).toBeNull();
    expect(state).toEqual(start());
  });
});

describe('end screen', () => {
  const update = (trigger: boolean) => updateEndScreen(state, trigger);

  beforeEach(() => {
    state.score = 0;
    endMission(state, 'aborted');
  });

  it('ignores Space for 60 frames, then takes a fresh press', () => {
    for (let f = 0; f < 60; f++) expect(update(f % 10 < 5)).toBe(false);
    expect(update(false)).toBe(false);
    expect(update(true)).toBe(true);
  });

  it('is not dismissed by a Space held since the last shot', () => {
    state.oldTrig0 = 0;
    for (let f = 0; f < 200; f++) expect(update(true)).toBe(false);
    update(false);
    expect(update(true)).toBe(true);
  });

  it('names the outcome, rank and class', () => {
    const result = { rankName: 'ENSIGN', classNumber: 4, totalScore: 120 };
    const lines = (reason: MissionEndReason) => endScreenLines({ ...result, reason });
    expect(lines('complete')).toEqual(['MISSION COMPLETE', 'NEW RANK IS', 'ENSIGN', 'CLASS 4']);
    expect(lines('aborted')[0]).toBe('MISSION ABORTED');
    expect(lines('energy')[0]).toBe('ZERO ENERGY');
    expect(lines('destroyed')).toEqual(
      ['SHIP DESTROYED', 'BY ZYLON FIRE', 'POSTHUMOUS RANK IS', 'ENSIGN', 'CLASS 4']);
    for (const reason of ['complete', 'aborted', 'energy', 'destroyed'] as const) {
      for (const line of lines(reason)) expect(line.length).toBeLessThanOrEqual(20);
    }
  });
});

describe('energy (DECENERGY, asm lines 9861-9897)', () => {
  it('ends the mission below zero, not at zero', () => {
    setEnergy(0, 0x10);
    subtractEnergy(state, 10);
    expect(state.isGameOver).toBe(false);
    subtractEnergy(state, 1);
    expect(state.isGameOver).toBe(true);
    expect(energy()).toEqual([0, 0]);
  });

  it('costs a point per 100 units, except in steps of 100', () => {
    setEnergy(0x50, 0x05);
    subtractEnergy(state, 10);
    expect(energy()).toEqual([0x49, 0x95]);
    expect(state.score).toBe(-1);
    subtractEnergy(state, 100);
    subtractEnergy(state, 1);
    expect(energy()).toEqual([0x48, 0x94]);
    expect(state.score).toBe(-1);
  });
});
