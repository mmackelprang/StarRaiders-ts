/**
 * Starbase docking sequence.
 *
 * Asm reference: DOCKING at $ACE6.
 *
 * Docking states:
 *   $00 = Not docked
 *   $FF = Orbit established (transfer vessel launching)
 *   $81 = Return transfer vessel
 *   $01 = Transfer complete
 */

import { GameState } from '../core/GameState';
import { DockState, ShapeType } from '../types';
import { POS_SIGN_POS, NEG } from '../constants';
import { repairAllSubsystems } from './Damage';

/**
 * Check docking conditions and update docking state each frame.
 * Called from game loop Phase 21.
 */
export function updateDocking(state: GameState): void {
  if (!state.isStarbaseSector) return;

  switch (state.dockState) {
    case DockState.NotDocked:
      checkDockingApproach(state);
      break;
    case DockState.OrbitEstablished:
      launchTransferVessel(state);
      break;
    case DockState.ReturnTransferVessel:
      checkTransferReturn(state);
      break;
    case DockState.TransferComplete:
      // Nothing to do — stay docked
      break;
  }
}

/** Check if all docking conditions are met. */
function checkDockingApproach(state: GameState): void {
  // Starbase center is PLAYER1 (index 1) in starbase sectors
  const col = state.pixelColumn[1];
  const row = state.pixelRow[1];

  // Conditions: centered on screen, close enough, stopped
  if (col < 60 || col > 100) return;
  if (row < 30 || row > 66) return;
  if (state.obj.zHi[1] > 2) return;  // Must be < +$02** (close)
  if (state.obj.yHi[1] > 1) return;  // Must be < +$01** (level)
  if (state.velocityLo !== 0) return; // Must be stopped

  // Orbit established
  state.dockState = DockState.OrbitEstablished;
  state.newTitlePhrase = 0x1B; // "ORBIT ESTABLISHED"
}

/** Launch transfer vessel from starbase. */
function launchTransferVessel(state: GameState): void {
  // Wait for title to clear before launching
  if (state.titleLifetime > 0) return;

  const tv = 4; // PLAYER4 = transfer vessel

  // Position behind starbase
  state.obj.xSign[tv] = POS_SIGN_POS;
  state.obj.xHi[tv] = 0;
  state.obj.xLo[tv] = 0;
  state.obj.ySign[tv] = POS_SIGN_POS;
  state.obj.yHi[tv] = 1;
  state.obj.yLo[tv] = 0;
  state.obj.zSign[tv] = POS_SIGN_POS;
  state.obj.zHi[tv] = 0x10;
  state.obj.zLo[tv] = 0;

  // Velocity toward player
  state.obj.xVel[tv] = 1;
  state.obj.yVel[tv] = NEG | 1;
  state.obj.zVel[tv] = NEG | 7;

  state.shapeType[tv] = ShapeType.TransferVessel;
  state.dockState = DockState.ReturnTransferVessel;
}

/** Check if transfer vessel has passed behind player (z crossed origin). */
function checkTransferReturn(state: GameState): void {
  const tv = 4;

  // Transfer vessel has reached us when z-sign flips to negative (passed origin)
  if (state.obj.zSign[tv] === 0 || (state.obj.zHi[tv] === 0 && state.obj.zLo[tv] < 2)) {
    completeTransfer(state);
  }
}

/** Complete the docking transfer — repair and refuel. */
function completeTransfer(state: GameState): void {
  state.dockState = DockState.TransferComplete;

  // Full energy
  state.energyHi = 0x99;
  state.energyLo = 0x99;

  // Repair all subsystems
  repairAllSubsystems(state);

  // Clear transfer vessel
  state.pixelColumn[4] = -1;
  state.pixelRow[4] = -1;

  state.newTitlePhrase = 0x1D; // "TRANSFER COMPLETE"
}
