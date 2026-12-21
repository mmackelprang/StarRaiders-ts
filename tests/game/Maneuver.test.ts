import { describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';
import { spawnZylons, maneuverZylons } from '../../src/game/Maneuver';
import { ZYLONSHAPTAB } from '../../src/data/CombatTables';
import { ShapeType, ViewMode } from '../../src/types';
import { POS_SIGN_POS } from '../../src/constants';

describe('Maneuver', () => {
  describe('spawnZylons', () => {
    it('spawns Zylons in a sector with Zylon units', () => {
      const state = new GameState();
      state.reset();
      state.galaxyMap[state.currentSector] = 2; // 2 Zylon units

      spawnZylons(state);

      // Both Zylon ships should be spawned with positive z
      expect(state.obj.zSign[0]).toBe(POS_SIGN_POS);
      expect(state.obj.zSign[1]).toBe(POS_SIGN_POS);
      expect(state.obj.zHi[0]).toBeGreaterThanOrEqual(0x18);
      expect(state.obj.zHi[1]).toBeGreaterThanOrEqual(0x18);
    });

    it('assigns a shape type from ZYLONSHAPTAB', () => {
      const state = new GameState();
      state.reset();
      state.galaxyMap[state.currentSector] = 1;

      spawnZylons(state);

      expect(ZYLONSHAPTAB).toContain(state.shapeType[0]);
    });

    it('does not spawn in empty sectors', () => {
      const state = new GameState();
      state.reset();
      state.galaxyMap[state.currentSector] = 0;
      state.obj.zHi[0] = 0;
      state.obj.zHi[1] = 0;

      spawnZylons(state);

      // Positions should remain unchanged (zeroed)
      expect(state.obj.zHi[0]).toBe(0);
      expect(state.obj.zHi[1]).toBe(0);
    });

    it('does not spawn in starbase sectors', () => {
      const state = new GameState();
      state.reset();
      state.galaxyMap[state.currentSector] = 5;
      state.obj.zHi[0] = 0;

      spawnZylons(state);

      expect(state.obj.zHi[0]).toBe(0);
    });

    it('spawns only 1 Zylon when sector has 1 unit', () => {
      const state = new GameState();
      state.reset();
      state.galaxyMap[state.currentSector] = 1;
      state.obj.zHi[1] = 0;
      state.obj.zLo[1] = 0;

      spawnZylons(state);

      // Only PLAYER 0 should be spawned
      expect(state.obj.zHi[0]).toBeGreaterThanOrEqual(0x18);
      // PLAYER 1 should remain at 0
      expect(state.obj.zHi[1]).toBe(0);
    });
  });

  describe('maneuverZylons', () => {
    it('skips in Galactic Chart view', () => {
      const state = new GameState();
      state.reset();
      state.viewMode = ViewMode.GalacticChart;
      state.obj.zHi[0] = 0x20;
      state.obj.zLo[0] = 0x50;
      const origZHi = state.obj.zHi[0];

      maneuverZylons(state);

      expect(state.obj.zHi[0]).toBe(origZHi);
    });

    it('applies velocity to Zylon position', () => {
      const state = new GameState();
      state.reset();
      state.viewMode = ViewMode.Front;
      state.obj.zSign[0] = POS_SIGN_POS;
      state.obj.zHi[0] = 0x20;
      state.obj.zLo[0] = 0;
      state.obj.xHi[0] = 0x10;
      state.obj.yHi[0] = 0x08;
      // Set a positive x velocity of 3
      state.obj.xVel[0] = 3;
      state.obj.yVel[0] = 0;
      state.obj.zVel[0] = 0;

      new GameLoop(state).tick();

      // x should have increased by 3 KM
      expect(state.obj.xHi[0]).toBe(0x10);
      expect(state.obj.xLo[0]).toBe(3);
    });

    it('skips inactive Zylons (z=0)', () => {
      const state = new GameState();
      state.reset();
      state.viewMode = ViewMode.Front;
      state.obj.zHi[0] = 0;
      state.obj.zLo[0] = 0;
      state.obj.xHi[0] = 0x10;
      state.obj.xVel[0] = 5;

      maneuverZylons(state);

      // Should not have been updated
      expect(state.obj.xHi[0]).toBe(0x10);
    });

    it('fires Zylon torpedo when count256 wraps to 0', () => {
      const state = new GameState();
      state.reset();
      state.viewMode = ViewMode.Front;
      state.count256 = 0;
      // Place Zylon ship 0 at a valid position
      state.obj.zSign[0] = POS_SIGN_POS;
      state.obj.zHi[0] = 0x20;
      state.obj.zLo[0] = 0x50;
      state.obj.xHi[0] = 0x10;
      state.obj.yHi[0] = 0x08;

      maneuverZylons(state);

      // PLAYER2 (index 2) should have the torpedo
      expect(state.shapeType[2]).toBe(ShapeType.PhotonTorpedo);
      // Torpedo should have negative z velocity (homing toward player)
      expect(state.obj.zVel[2] & 0x80).toBe(0x80);
    });

    it('does not fire torpedo when game is over', () => {
      const state = new GameState();
      state.reset();
      state.viewMode = ViewMode.Front;
      state.count256 = 0;
      state.isGameOver = true;
      state.obj.zHi[0] = 0x20;
      state.obj.zLo[0] = 0x50;

      maneuverZylons(state);

      // No torpedo should be created
      expect(state.shapeType[2]).toBe(0);
    });
  });
});
