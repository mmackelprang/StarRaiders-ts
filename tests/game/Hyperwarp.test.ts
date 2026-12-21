import { describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import {
  engageHyperwarp, abortHyperwarp, updateHyperwarp, selectWarp,
} from '../../src/game/Hyperwarp';
import { ShapeType, ViewMode } from '../../src/types';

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
      state.warpEnergy = 1;
      state.warpArrivalColumn = 0x20;
      state.warpArrivalRow = 0x30;
      // Pre-compute arrival sector (normally done during hyperspace transition)
      const arrSector = (0x30 & 0x70) | (0x20 >>> 3);
      state.arrivalSector = arrSector;
      state.galaxyMap[arrSector] = 0;

      // First call: decrements energy to 0
      updateHyperwarp(state);
      expect(state.warpEnergy).toBe(0);

      // Second call: energy is 0, triggers completeWarp
      updateHyperwarp(state);
      expect(state.warpState).toBe(0);
      expect(state.currentSector).toBe(arrSector);
    });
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
