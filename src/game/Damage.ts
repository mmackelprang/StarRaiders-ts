/**
 * Subsystem damage and repair.
 *
 * Asm reference: DAMAGE at $AEE1, DAMAGEPROBTAB at $BF10.
 *
 * 6 subsystems can be OK (0), DAMAGED (1), or DESTROYED (2).
 * Damage probability is mission-level dependent.
 */

import { GameState } from '../core/GameState';
import { DAMAGEPROBTAB } from '../data/GalaxyTables';
import { SubSystem } from '../types';
import { randomByte } from '../math/FixedPoint';

/**
 * Attempt to damage a random subsystem after a Zylon torpedo hit.
 * Called from the hit processing chain.
 */
export function applyDamage(state: GameState): void {
  if (state.isDemoMode) return;

  // Check damage probability for mission level
  const prob = DAMAGEPROBTAB[state.missionLevel];
  if (randomByte() >= prob) return; // No damage this time

  // Pick random subsystem (0-5), with ~25% chance of no damage
  const roll = randomByte() & 0x07;
  if (roll >= 6) return; // 6,7 = no damage (25% built-in escape)
  const subsys = roll as number;

  // Skip if already destroyed
  if (state.subsystemDamage[subsys] >= 2) return;

  // Determine severity: destroy if torpedo lifetime >= 30
  // (For simplicity, we always check for upgrade from damaged to destroyed)
  const isDestroy = state.subsystemDamage[subsys] === 1 || (randomByte() & 1) === 1;

  if (isDestroy) {
    // Special rule: Computer can't be destroyed if LRS already destroyed (and vice versa)
    if (subsys === SubSystem.Computer && state.subsystemDamage[SubSystem.SectorScan] >= 2) return;
    if (subsys === SubSystem.SectorScan && state.subsystemDamage[SubSystem.Computer] >= 2) return;

    state.subsystemDamage[subsys] = 2; // Destroyed
  } else {
    state.subsystemDamage[subsys] = 1; // Damaged
  }

  // Apply immediate effects
  applySubsystemEffects(state, subsys);
}

/** Apply effects of subsystem damage/destruction. */
function applySubsystemEffects(state: GameState, subsys: number): void {
  const level = state.subsystemDamage[subsys];

  switch (subsys) {
    case SubSystem.Shields:
      if (level >= 2) {
        state.drainShields = 0;
        state.shieldsColor = 0;
      }
      break;
    case SubSystem.Computer:
      if (level >= 2) {
        state.drainAttComp = 0;
      }
      break;
    case SubSystem.Engines:
      if (level >= 2) {
        // Engines destroyed: cap velocity
        state.newVelocity = Math.min(state.newVelocity, 4);
      }
      break;
  }
}

/** Repair all subsystems (called during starbase docking). */
export function repairAllSubsystems(state: GameState): void {
  state.subsystemDamage.fill(0);
}
