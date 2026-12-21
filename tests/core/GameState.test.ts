import { describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { ViewMode, MissionLevel, DockState, HitBadness } from '../../src/types';
import { NUMSPCOBJ_NORM, GC_SECTORS } from '../../src/constants';
import { seedRandom } from '../../src/math/FixedPoint';

describe('GameState', () => {
  it('initializes with default values', () => {
    const s = new GameState();
    expect(s.viewMode).toBe(ViewMode.Front);
    expect(s.missionLevel).toBe(MissionLevel.Novice);
    expect(s.maxSpaceObjIndex).toBe(NUMSPCOBJ_NORM - 1);
  });

  it('reset clears state correctly', () => {
    seedRandom(42);
    const s = new GameState();
    s.killCount = 10;
    s.viewMode = ViewMode.GalacticChart;
    s.reset();

    expect(s.killCount).toBe(0);
    expect(s.viewMode).toBe(ViewMode.Front);
    expect(s.newVelocity).toBe(32); // Speed 6
    expect(s.energyHi).toBe(0x99);
    expect(s.energyLo).toBe(0x99);
    expect(s.dockState).toBe(DockState.NotDocked);
    expect(s.hitBadness).toBe(HitBadness.NoHit);
  });

  it('galaxy map is populated after reset', () => {
    seedRandom(42);
    const s = new GameState();
    s.reset();

    // Should have some non-zero sectors (Zylons and starbases)
    let nonZero = 0;
    let starbases = 0;
    for (let i = 0; i < GC_SECTORS; i++) {
      if (s.galaxyMap[i] > 0) nonZero++;
      if (s.galaxyMap[i] === 5) starbases++;
    }
    expect(nonZero).toBeGreaterThan(10);
    expect(starbases).toBeGreaterThanOrEqual(2);
    expect(starbases).toBeLessThanOrEqual(3);
  });

  it('stars are initialized with positive z', () => {
    seedRandom(42);
    const s = new GameState();
    s.reset();

    for (let i = 5; i <= 16; i++) {
      expect(s.obj.zSign[i]).toBe(1); // Positive z (in front)
      expect(s.obj.zHi[i]).toBeGreaterThan(0); // Not at origin
    }
  });

  it('get/set coordinate helpers work', () => {
    const s = new GameState();
    s.setZ(0, { sign: 1, hi: 0x10, lo: 0x20 });
    const c = s.getZ(0);
    expect(c.sign).toBe(1);
    expect(c.hi).toBe(0x10);
    expect(c.lo).toBe(0x20);

    s.setX(5, { sign: 0, hi: 0xAB, lo: 0xCD });
    const x = s.getX(5);
    expect(x.sign).toBe(0);
    expect(x.hi).toBe(0xAB);
    expect(x.lo).toBe(0xCD);
  });
});
