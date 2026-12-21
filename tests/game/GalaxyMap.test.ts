import { describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { countZylons, updateGalaxyMovement } from '../../src/game/GalaxyMap';
import { GC_SECTORS } from '../../src/constants';
import { seedRandom } from '../../src/math/FixedPoint';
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

  /** The generator has 255 states, so this is every chart that there can be */
  function forEveryChart(check: (state: GameState, level: MissionLevel, name: string) => void) {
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
    forEveryChart((state, level, name) => {
      const counts = [0, 0, 0, 0, 0, 0];
      state.galaxyMap.forEach(content => counts[content]++);
      const n = level + 3;
      expect(counts, name).toEqual([GC_SECTORS - 4 * n, 0, n, n, n, n]);
      expect(state.galaxyMap[state.currentSector], name).toBe(0);
    });
  });

  it('puts starbases off the edge, with four free neighbours', () => {
    forEveryChart((state, _, name) => {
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
    forEveryChart((state, _, name) => {
      state.huntTimer = 0; // The groups set out at once
      state.zylonUnitTimer = 0;
      state.clockTimer = 0;
      updateGalaxyMovement(state);
      expect(state.starbasesDestroyed, name).toBe(0);
    });
  });

  it('never loses the first starbase without a warning before', () => {
    forEveryChart((state, _, name) => {
      let wasWarned = false;
      for (let move = 0; move < 60 && state.starbasesDestroyed === 0; move++) {
        state.zylonUnitTimer = 0;
        state.clockTimer = 0;
        updateGalaxyMovement(state);
        if (state.starbasesDestroyed > 0) expect(wasWarned, name).toBe(true);
        if (state.newTitlePhrase === 0x13) wasWarned = true;
      }
    });
  });
});
