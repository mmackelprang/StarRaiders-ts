/**
 * Subsystem damage and repair.
 *
 * Asm reference: DAMAGE at lines 6775-6829, DAMAGEPROBTAB at line 11264.
 *
 * 6 subsystems can be OK (0), DAMAGED (1), or DESTROYED (2).
 * Damage probability is mission-level dependent.
 */

import { GameState } from '../core/GameState';
import { DAMAGEPROBTAB } from '../data/GalaxyTables';
import { BeepPattern, SubSystem } from '../types';
import { randomByte } from '../math/FixedPoint';
import { updateShieldsColor } from './Controls';

/** A Zylon torpedo with this many game loops left destroys what it hits (asm line 6794) */
const DESTROYING_TORPEDO_LIFE = 30;

/** Title phrases per subsystem. DAMAGEPHRTAB and DESTROYPHRTAB at asm lines 11270-11283 */
const DAMAGED_PHRASE: readonly number[] = [0x55, 0x5B, 0x61, 0x67, 0x6D, 0x71];
const DESTROYED_PHRASE: readonly number[] = [0x58, 0x5E, 0x64, 0x6A, 0x6F, 0x73];

/**
 * Attempt to damage a random subsystem after a Zylon torpedo hit. The torpedo must
 * still have its lifetime, which decides how bad the damage is.
 */
export function applyDamage(state: GameState): void {
  if (state.isDemoMode || state.godMode) return;

  // One random number decides whether something is hit, and what. Tries again if that
  // is destroyed already (asm lines 6780-6791).
  let subsys: number;
  do {
    const random = randomByte();
    if (random >= DAMAGEPROBTAB[state.missionLevel]) return;
    subsys = random & 0x07;
    if (subsys >= 6) return;
  } while (state.subsystemDamage[subsys] >= 2);

  const isDestroyed = state.zylonTorpedoLife >= DESTROYING_TORPEDO_LIFE && !isLastSensor(state, subsys);
  if (isDestroyed) state.subsystemDamage[subsys] = 2;
  else state.subsystemDamage[subsys] = 1;

  if (state.subsystemDamage[SubSystem.Computer] >= 2) state.drainAttComp = 0;
  if (isDestroyed) updateShieldsColor(state);

  state.newTitlePhrase = 0x52; // "DAMAGE CONTROL"
  state.queuedTitlePhrase = (isDestroyed ? DESTROYED_PHRASE : DAMAGED_PHRASE)[subsys];
  state.soundQueue.push({ type: 'beep', pattern: BeepPattern.DamageReport });
}

/** The computer and the Long-Range Scan are never both destroyed (asm lines 6801-6808) */
function isLastSensor(state: GameState, subsys: number): boolean {
  return (subsys === SubSystem.Computer && state.subsystemDamage[SubSystem.SectorScan] >= 2)
    || (subsys === SubSystem.SectorScan && state.subsystemDamage[SubSystem.Computer] >= 2);
}

/** Repair all subsystems (called during starbase docking). */
export function repairAllSubsystems(state: GameState): void {
  state.subsystemDamage.fill(0);
  updateShieldsColor(state);
}
