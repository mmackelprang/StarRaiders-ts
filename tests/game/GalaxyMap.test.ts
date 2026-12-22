import { beforeEach, describe, it, expect } from 'vitest';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { removeTarget } from '../../src/game/Combat';
import { countZylons, updateGalaxyMovement } from '../../src/game/GalaxyMap';
import { GC_SECTORS } from '../../src/constants';
import { randomByte, seedRandom } from '../../src/math/FixedPoint';
import { MissionLevel } from '../../src/types';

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

    expect(totalZylons).toBe(3 * (2 + 3 + 4)); // Novice
    expect(countZylons(state)).toBe(totalZylons);
  });
});

describe('setup of the Galactic Chart (asm lines 8515-8558)', () => {
  const LEVELS = [MissionLevel.Novice, MissionLevel.Pilot, MissionLevel.Warrior, MissionLevel.Commander];

  function forManyCharts(check: (state: GameState, level: MissionLevel, name: string) => void) {
    const state = new GameState();
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 255; seed++) {
        seedRandom(seed);
        state.reset(level);
        check(state, level, `level ${level}, seed ${seed}`);
      }
    }
  }

  it('has level + 3 sectors of each kind, and nothing where our ship starts', () => {
    forManyCharts((state, level, name) => {
      const counts = [0, 0, 0, 0, 0, 0];
      state.galaxyMap.forEach(content => counts[content]++);
      const n = level + 3;
      expect(counts, name).toEqual([GC_SECTORS - 4 * n, 0, n, n, n, n]);
      expect(state.galaxyMap[state.currentSector], name).toBe(0);
    });
  });

  it('puts starbases off the edge, with four free neighbours', () => {
    forManyCharts((state, _, name) => {
      state.galaxyMap.forEach((content, sector) => {
        if (content !== 5) return;
        const [row, column] = [sector >> 4, sector & 15];
        expect(row > 0 && row < 7 && column > 0 && column < 15, `${name}, sector ${sector}`).toBe(true);
        const around = [-16, -1, 1, 16].map(offset => sector + offset);
        expect(around.every(s => state.galaxyMap[s] === 0 && s !== state.currentSector), name).toBe(true);
      });
    });
  });

  it('never loses a starbase in the first move of the Zylons', () => {
    forManyCharts((state, _, name) => {
      state.zylonUnitTimer = 0;
      state.clockTimer = 0;
      updateGalaxyMovement(state);
      expect(state.starbasesDestroyed, name).toBe(0);
    });
  });

  it('takes no ships away, and warns before the first starbase is lost, in 15 minutes without a player', () => {
    const CLOCK_TICKS = 15 * 60 * 60 / 41; // One in 41 game loops
    const charts = [0, 0, 0, 0];
    forManyCharts((state, level, name) => {
      let wasWarned = false;
      let ships = countZylons(state);
      for (let i = 0; i < CLOCK_TICKS; i++) {
        const lost = state.starbasesDestroyed;
        state.clockTimer = 0;
        updateGalaxyMovement(state);
        if (state.zylonUnitTimer !== 49 && state.zylonUnitTimer !== 99) continue; // No turn
        ships += 2 * (state.starbasesDestroyed - lost);
        if (countZylons(state) !== ships) expect(countZylons(state), name).toBe(ships);
        if (lost === 0 && state.starbasesDestroyed > 0) {
          expect(wasWarned, name).toBe(true);
          charts[level]++;
        }
        if (state.newTitlePhrase === 0x13) wasWarned = true;
      }
    });
    // The ROM's own code, run on a 6502 emulator, loses one in 245, 254, 254 and 255 of 255 charts
    expect(charts[0], 'Novice charts that lose a starbase').toBeGreaterThan(232);
    expect(charts[0]).toBeLessThan(254);
    expect(Math.min(...charts.slice(1)), 'others').toBeGreaterThan(249);
  });
});

describe('a turn of the Zylons (asm lines 8885-9095)', () => {
  const BASE = 0x35;
  let state: GameState;

  beforeEach(() => {
    seedRandom(1);
    state = new GameState();
    state.reset();
  });

  function chart(sectors: Record<number, number>) {
    state.galaxyMap.fill(0);
    for (const [sector, content] of Object.entries(sectors)) state.galaxyMap[Number(sector)] = content;
  }

  function turn() {
    state.zylonUnitTimer = 0;
    state.clockTimer = 0;
    updateGalaxyMovement(state);
  }

  /** Sectors with Zylons, and how many */
  const units = () => Array.from(state.galaxyMap.entries()).filter(([, n]) => n >= 1 && n <= 4);

  it('comes first after 100 clock ticks, and picks a starbase to hunt at once', () => {
    chart({ [BASE]: 5, 0x38: 2 });
    const loop = new GameLoop(state);
    const tick = () => {
      loop.tick();
      removeTarget(state, 2); // A meteor could destroy the idle ship
    };
    for (let i = 0; i < 99 * 41; i++) tick();
    expect(units()).toEqual([[0x38, 2]]);
    tick();
    expect(state.huntSector).toBe(BASE);
    expect([state.huntTimer, state.zylonUnitTimer]).toEqual([7, 49]);
    expect(units()).toEqual([[0x37, 2]]);
    for (let i = 0; i < 50 * 41 - 1; i++) tick();
    expect(units()).toEqual([[0x37, 2]]);
    tick();
    expect(units()).not.toEqual([[0x37, 2]]);
  });

  it('starts the hunt afresh with a new mission', () => {
    turn();
    expect(state.huntTimer).toBe(7);
    state.reset();
    expect([state.huntSector, state.huntTimer, state.zylonUnitTimer, state.clockTimer]).toEqual([0, 0, 99, 0]);
  });

  it('moves whole units, one sector at most, in any direction', () => {
    for (let sector = 0; sector < GC_SECTORS; sector++) {
      if (sector === BASE) continue;
      state.currentSector = sector === 0x7F ? 0 : 0x7F;
      chart({ [BASE]: 5, [sector]: 2 });
      for (let i = 0; i < 3 && units()[0][0] === sector; i++) turn(); // 1 in 256 stays
      expect(units()).toHaveLength(1);
      const [[to, ships]] = units();
      expect(ships).toBe(2);
      expect([1, 15, 16, 17], `${sector} to ${to}`).toContain(Math.abs(to - sector));
    }
  });

  it('takes the first sector that is closer, in the order NE, E, SE, S, SW, W, NW, N', () => {
    const step = (from: number, ...taken: number[]) => {
      chart({ [BASE]: 5, [from]: 1 });
      for (const sector of taken) state.galaxyMap[sector] = 5;
      state.huntSector = BASE;
      state.huntTimer = 7;
      turn();
      return units()[0][0];
    };
    expect(step(0x31)).toBe(0x32);
    expect(step(0x31, 0x32)).toBe(0x22);
    expect(step(0x31, 0x32, 0x22)).toBe(0x42);
    expect(step(0x31, 0x32, 0x22, 0x42)).toBe(0x31);
    expect(step(0x02)).toBe(0x03); // E, SE and S are closer
    expect(step(0x62)).toBe(0x53); // NE is
  });

  it('may leave the chart on one side and come in on the other, as in the ROM', () => {
    chart({ 0x31: 5, 0x3F: 1 });
    state.huntSector = 0x31;
    state.huntTimer = 7;
    turn();
    expect(units()).toEqual([[0x30, 1]]);
  });

  it('leaves the unit in our sector where it is, and keeps others out', () => {
    state.currentSector = 0x33;
    chart({ [BASE]: 5, 0x33: 2, 0x32: 1 });
    for (let i = 0; i < 40; i++) {
      turn();
      expect(state.galaxyMap[0x33]).toBe(2);
    }
    chart({ [BASE]: 5, 0x32: 1 });
    for (let i = 0; i < 40; i++) {
      turn();
      expect(state.galaxyMap[0x33]).toBe(0);
    }
  });

  it('moves units of 3 less often than small ones, and of 4 least (asm line 11485)', () => {
    const moved = [0, 0, 0, 0, 0];
    for (let seed = 1; seed <= 255; seed++) {
      for (const ships of [1, 2, 3, 4]) {
        seedRandom(seed);
        chart({ [BASE]: 5, 0x05: ships });
        state.huntSector = BASE;
        state.huntTimer = 7;
        turn();
        if (state.galaxyMap[0x05] === 0) moved[ships]++;
      }
    }
    // Chances of 255, 255, 192 and 32 in 256
    expect(Math.min(moved[1], moved[2])).toBeGreaterThan(250);
    expect(Math.abs(moved[3] - 191)).toBeLessThan(25);
    expect(Math.abs(moved[4] - 32)).toBeLessThan(18);
  });

  it('hunts one starbase for 8 turns, and then picks again', () => {
    chart({ [BASE]: 5, 0x5C: 5, 0x11: 2 });
    turn();
    const picks = new Set<number>();
    for (let round = 0; round < 30; round++) {
      const hunted = state.huntSector;
      for (let i = 6; i >= 0; i--) {
        turn();
        expect([state.huntSector, state.huntTimer]).toEqual([hunted, i]);
      }
      seedRandom(8 * round + 1);
      turn();
      expect(state.huntTimer).toBe(7);
      picks.add(state.huntSector);
    }
    expect(picks).toEqual(new Set([BASE, 0x5C]));
  });

  it('takes the last starbase on the chart if chance finds none in 128 tries (asm lines 8957-8963)', () => {
    seedRandom(1);
    const tried = new Set(Array.from({ length: 128 }, () => randomByte() & 0x7F));
    const missed = Array.from({ length: GC_SECTORS }, (_, i) => i).filter(i => !tried.has(i));
    expect(missed.length).toBeGreaterThan(1);
    const [first, last] = [missed[0], missed[missed.length - 1]];
    chart({ [first]: 5, [last]: 5 });
    seedRandom(1);
    turn();
    expect(state.huntSector).toBe(last);
  });

  it('picks again at once when the hunted starbase is gone, and rests without any', () => {
    chart({ [BASE]: 5, 0x5C: 5, 0x11: 2 });
    turn();
    state.galaxyMap[state.huntSector] = 0;
    const left = state.huntSector === BASE ? 0x5C : BASE;
    turn();
    expect([state.huntSector, state.huntTimer]).toEqual([left, 7]);
    state.galaxyMap[left] = 0;
    const before = units();
    for (let i = 0; i < 20; i++) turn();
    expect(units()).toEqual(before);
    state.galaxyMap[0x22] = 5; // Finds it even if chance does not
    turn();
    expect(state.huntSector).toBe(0x22);
  });
});
