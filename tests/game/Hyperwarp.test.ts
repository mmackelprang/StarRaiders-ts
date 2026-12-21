import { describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import {
  engageHyperwarp, abortHyperwarp, updateHyperwarp, selectWarp,
} from '../../src/game/Hyperwarp';
import { GameLoop } from '../../src/core/GameLoop';
import { MissionLevel, ShapeType, ViewMode } from '../../src/types';

describe('Hyperwarp', () => {
  describe('engageHyperwarp', () => {
    it('sets warp state to engaged', () => {
      const state = new GameState();
      state.reset();

      engageHyperwarp(state);

      expect(state.warpState).toBe(0x7F);
      expect(state.newVelocity).toBe(255);
      expect(state.drainEngines).toBe(30);
    });

    it('initializes Hyperwarp Target Marker at PLAYER3', () => {
      const state = new GameState();
      state.reset();

      engageHyperwarp(state);

      expect(state.shapeType[3]).toBe(ShapeType.HyperwarpMarker);
      expect(state.obj.zHi[3]).toBe(0x1F);
      expect(state.obj.zSign[3]).toBe(1);
    });

    it('does not double-engage', () => {
      const state = new GameState();
      state.reset();
      state.warpState = 0x7F;
      state.newVelocity = 50;

      engageHyperwarp(state);

      expect(state.newVelocity).toBe(50); // Unchanged
    });
  });

  describe('abortHyperwarp', () => {
    it('resets warp state and penalizes energy', () => {
      const state = new GameState();
      state.reset();
      engageHyperwarp(state);

      const energyBefore = (state.energyHi >> 4) * 1000 +
        (state.energyHi & 0xF) * 100 +
        (state.energyLo >> 4) * 10 +
        (state.energyLo & 0xF);

      abortHyperwarp(state);

      expect(state.warpState).toBe(0);
      expect(state.newVelocity).toBe(0);

      const energyAfter = (state.energyHi >> 4) * 1000 +
        (state.energyHi & 0xF) * 100 +
        (state.energyLo >> 4) * 10 +
        (state.energyLo & 0xF);

      expect(energyBefore - energyAfter).toBe(100);
    });

    it('does nothing when not warping', () => {
      const state = new GameState();
      state.reset();

      abortHyperwarp(state);

      expect(state.warpState).toBe(0);
      expect(state.energyHi).toBe(0x99);
      expect(state.energyLo).toBe(0x99);
    });
  });

  describe('updateHyperwarp', () => {
    it('does nothing when warp is off', () => {
      const state = new GameState();
      state.reset();
      state.velocityLo = 50;

      updateHyperwarp(state);

      expect(state.warpState).toBe(0);
    });

    it('transitions to hyperspace when velocity >= 254', () => {
      const state = new GameState();
      state.reset();
      engageHyperwarp(state);
      state.velocityLo = 254;

      updateHyperwarp(state);

      expect(state.warpState).toBe(0xFF);
      expect(state.velocityHi).toBe(1);
    });

    it('drains warp energy in hyperspace phase', () => {
      const state = new GameState();
      state.reset();
      state.warpState = 0xFF;
      state.warpEnergy = 5;

      updateHyperwarp(state);

      expect(state.warpEnergy).toBe(4);
    });

    it('completes warp when energy reaches 0', () => {
      const state = new GameState();
      state.reset();
      state.warpState = 0xFF;
      state.warpEnergy = 2;
      state.warpArrivalColumn = 0x20;
      state.warpArrivalRow = 0x30;
      // Pre-compute arrival sector (normally done during hyperspace transition)
      const arrSector = (0x30 & 0x70) | (0x20 >>> 3);
      state.arrivalSector = arrSector;
      state.galaxyMap[arrSector] = 0;

      updateHyperwarp(state);
      expect(state.warpState).toBe(0xFF);

      // The last unit is not charged (asm lines 4818-4822)
      updateHyperwarp(state);
      expect([state.energyHi, state.energyLo]).toEqual([0x99, 0x89]);
      expect(state.warpState).toBe(0);
      expect(state.currentSector).toBe(arrSector);
    });
  });

  describe('destination', () => {
    /** Warp hands-off and return the state on arrival */
    function warp(row: number, prepare: (state: GameState) => void = () => {}) {
      const state = new GameState();
      state.reset();
      state.galaxyMap.fill(0);
      state.galaxyMap[0] = 1; // The mission goes on
      state.warpArrivalRow = row;
      state.warpArrivalColumn = 0x54;
      prepare(state);
      engageHyperwarp(state);
      const loop = new GameLoop(state);
      for (let f = 0; f < 900 && state.warpState !== 0; f++) loop.tick();
      return state;
    }

    it('is the chosen position in all 128 rows in Novice missions', () => {
      for (let row = 0; row < 128; row++) {
        const state = warp(row);
        expect([state.warpDepartureRow, state.warpDepartureColumn, state.currentSector])
          .toEqual([row, 0x54, (row & 0x70) | 0x0A]);
      }
    });

    it('follows the target marker as in the ROM (asm lines 4760-4774)', () => {
      const state = new GameState();
      state.reset();
      engageHyperwarp(state);
      // [x sign, column, y sign, row] and the offset in chart pixels
      for (const [xSign, column, ySign, row, dColumn, dRow] of [
        [1, 80, 1, 47, 0, 0], [1, 85, 1, 46, 5, -2], [0, 75, 1, 48, -6, 2],
        [1, 80, 0, 48, 0, 3], [1, 80, 0, 50, 0, 7],
      ]) {
        state.obj.xSign[3] = xSign;
        state.obj.ySign[3] = ySign;
        state.pixelColumn[3] = column;
        state.pixelRow[3] = row;
        updateHyperwarp(state);
        expect([state.warpArrivalColumn - state.warpTempColumn, state.warpArrivalRow - state.warpTempRow])
          .toEqual([dColumn, dRow]);
      }
    });

    it('is not shifted by an old torpedo position when warping from the chart', () => {
      const state = warp(0x47, s => {
        s.viewMode = ViewMode.GalacticChart;
        s.pixelColumn[3] = 100;
        s.pixelRow[3] = 90;
      });
      expect(state.currentSector).toBe(0x4A);
    });
  });

  it('veers with the strength for bits 7..6 of the energy (asm lines 7304-7315 and 4789-4798)', () => {
    for (const [level, energy, min, max] of [
      [MissionLevel.Pilot, 0x3F, 16, 31], [MissionLevel.Pilot, 0x40, 32, 63],
      [MissionLevel.Pilot, 0x98, 64, 95], [MissionLevel.Commander, 0xC0, 96, 127],
      [MissionLevel.Novice, 0xC0, 0, 0],
    ]) {
      const state = new GameState();
      state.reset();
      state.missionLevel = level;
      state.warpEnergy = energy;
      engageHyperwarp(state);
      const speeds = new Set<number>([0]);
      for (let f = 0; f < 2000; f++) {
        updateHyperwarp(state);
        speeds.add(state.obj.xVel[3] & 0x7F);
        speeds.add(state.obj.yVel[3] & 0x7F);
      }
      const top = Math.max(...speeds);
      expect(top).toBeGreaterThanOrEqual(min);
      expect(top).toBeLessThanOrEqual(max);
      expect([...speeds].every(speed => speed === 0 || speed >= 16)).toBe(true);
    }
  });

  describe('selectWarp', () => {
    it('moves arrival marker on Galactic Chart', () => {
      const state = new GameState();
      state.reset();
      state.viewMode = ViewMode.GalacticChart;
      state.count8 = 0; // Even = process
      const origCol = state.warpArrivalColumn;

      selectWarp(state, 1, 0);

      expect(state.warpArrivalColumn).toBe((origCol + 1) & 0x7F);
    });

    it('does nothing when warp is engaged', () => {
      const state = new GameState();
      state.reset();
      state.viewMode = ViewMode.GalacticChart;
      state.warpState = 0x7F;
      const origCol = state.warpArrivalColumn;

      selectWarp(state, 1, 0);

      expect(state.warpArrivalColumn).toBe(origCol);
    });

    it('does nothing outside Galactic Chart view', () => {
      const state = new GameState();
      state.reset();
      state.viewMode = ViewMode.Front;
      const origCol = state.warpArrivalColumn;

      selectWarp(state, 1, 0);

      expect(state.warpArrivalColumn).toBe(origCol);
    });

    it('recalculates warp energy after move', () => {
      const state = new GameState();
      state.reset();
      state.viewMode = ViewMode.GalacticChart;
      state.count8 = 0;
      state.warpArrivalColumn = 0x00; // Far left
      state.warpDepartureColumn = 0x70; // Far right

      selectWarp(state, 0, 0); // No movement but triggers calcWarp

      // warpEnergy should be positive (large distance)
      expect(state.warpEnergy).toBeGreaterThan(0);
    });
  });
});
