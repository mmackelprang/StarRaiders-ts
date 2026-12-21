import { describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { updateDocking } from '../../src/game/Docking';
import { DockState } from '../../src/types';
import { POS_SIGN_POS } from '../../src/constants';

describe('Docking', () => {
  it('does nothing when not in starbase sector', () => {
    const state = new GameState();
    state.reset();
    state.isStarbaseSector = false;

    updateDocking(state);

    expect(state.dockState).toBe(DockState.NotDocked);
  });

  it('establishes orbit when conditions are met', () => {
    const state = new GameState();
    state.reset();
    state.isStarbaseSector = true;

    // Place starbase center (PLAYER1) at correct position
    state.pixelColumn[1] = 80;
    state.pixelRow[1] = 48;
    state.obj.zSign[1] = POS_SIGN_POS;
    state.obj.zHi[1] = 1; // Close enough
    state.obj.yHi[1] = 0; // Level
    state.velocityLo = 0;  // Stopped

    updateDocking(state);

    expect(state.dockState).toBe(DockState.OrbitEstablished);
  });

  it('does not dock when moving', () => {
    const state = new GameState();
    state.reset();
    state.isStarbaseSector = true;
    state.pixelColumn[1] = 80;
    state.pixelRow[1] = 48;
    state.obj.zHi[1] = 1;
    state.obj.yHi[1] = 0;
    state.velocityLo = 5; // Still moving

    updateDocking(state);

    expect(state.dockState).toBe(DockState.NotDocked);
  });

  it('launches transfer vessel after orbit', () => {
    const state = new GameState();
    state.reset();
    state.isStarbaseSector = true;
    state.dockState = DockState.OrbitEstablished;
    state.titleLifetime = 0; // Title cleared

    updateDocking(state);

    expect(state.dockState).toBe(DockState.ReturnTransferVessel);
    expect(state.obj.zHi[4]).toBe(0x10); // Transfer vessel position
  });

  it('completes transfer when vessel reaches player', () => {
    const state = new GameState();
    state.reset();
    state.isStarbaseSector = true;
    state.dockState = DockState.ReturnTransferVessel;
    state.energyHi = 0x50; // 5000
    state.energyLo = 0x00;

    // Simulate vessel at origin
    state.obj.zSign[4] = POS_SIGN_POS;
    state.obj.zHi[4] = 0;
    state.obj.zLo[4] = 1;

    updateDocking(state);

    expect(state.dockState).toBe(DockState.TransferComplete);
    expect(state.energyHi).toBe(0x99); // Full energy
    expect(state.energyLo).toBe(0x99);
  });
});
