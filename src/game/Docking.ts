/**
 * Starbase and docking sequence.
 *
 * Asm reference: DOCKING at lines 6160-6315.
 *
 * In a starbase sector PLAYER2 is the centre of the starbase, PLAYER0 and PLAYER1
 * are its wings, and PLAYER4 is the transfer vessel.
 *
 * Docking states:
 *   $00 = Not docked
 *   $FF = Orbit established (transfer vessel launching)
 *   $81 = Return transfer vessel
 *   $01 = Transfer complete
 */

import { GameState } from '../core/GameState';
import { BeepPattern, DockState, NoisePattern, ShapeType, ViewMode } from '../types';
import { POS_SIGN_POS, NEG } from '../constants';
import { PLSHAPHEIGHTTAB } from '../data/ShapeMetadata';
import { randomByte } from '../math/FixedPoint';
import { coordFromSigned } from '../math/PositionVector';
import { initExplosion, removeTarget, viewRangeHi } from './Combat';
import { repairAllSubsystems } from './Damage';

const CENTER = 2;
const VESSEL = 4;

/** Wing slots with their shape and column offset (PLSTARBAOFFTAB, asm line 11199) */
const WINGS = [
  { slot: 0, shape: ShapeType.StarbaseLeft, column: -8 },
  { slot: 1, shape: ShapeType.StarbaseRight, column: 8 },
] as const;

/**
 * Docking window of the starbase centre in playfield pixels.
 *
 * The ROM checks PLAYER columns 120..135 and rows 104..119 (asm lines 6209-6219).
 * - Column: a PLAYER at relative pixel column n has column 125 + n (right half) or
 *   124 - n (left half, asm lines 9409-9428), so n is 0..10 to the right or 0..4 to
 *   the left. The port draws it at 80 + n or 80 - n: 76..90.
 * - Row: in the upper half a PLAYER at relative pixel row n has row 121 - 2 * n
 *   (asm lines 9487-9510), so n is 1..8. The port draws it at 48 - n: 40..47.
 */
const DOCK_COLUMN_MIN = 76;
const DOCK_COLUMN_MAX = 90;
const DOCK_ROW_MIN = 40;
const DOCK_ROW_MAX = 47;

/** The starbase cannot come closer than this many KM (asm line 6204) */
const MIN_STARBASE_Z = 32;

/**
 * Place a starbase in the sector, at least $7100 KM ahead of our ship.
 * Asm reference: lines 4849-4873.
 */
export function spawnStarbase(state: GameState): void {
  state.isStarbaseSector = true;
  state.dockState = DockState.NotDocked;

  const randomHi = () => randomByte() & state.vicinityMask;
  const randomSigned = (lo: number) => {
    const value = (randomHi() << 8) | lo;
    return coordFromSigned(randomByte() & 1 ? value : -value);
  };
  state.setZ(CENTER, { sign: POS_SIGN_POS, hi: randomHi() | 0x71, lo: state.obj.zLo[CENTER] });
  state.setX(CENTER, randomSigned(state.obj.xLo[CENTER]));
  state.setY(CENTER, randomSigned(state.obj.yLo[CENTER]));

  state.shapeType[CENTER] = ShapeType.StarbaseCenter;
  for (const wing of WINGS) state.shapeType[wing.slot] = wing.shape;
  for (let i = 0; i <= CENTER; i++) {
    state.obj.xVel[i] = 0;
    state.obj.yVel[i] = 0;
    state.obj.zVel[i] = 0;
  }
  placeStarbaseWings(state);
}

/**
 * Make the wings follow the centre of the starbase, in space and on screen: 8 pixels
 * to either side, their top 4 shape lines below its top. Asm reference: lines 3700-3717.
 */
export function placeStarbaseWings(state: GameState): void {
  if (!state.isStarbaseSector) return;

  const column = state.pixelColumn[CENTER];
  const row = state.pixelRow[CENTER];
  const cell = Math.min(viewRangeHi(state, CENTER), 15) >> 1;
  const halfHeight = (shape: ShapeType) => PLSHAPHEIGHTTAB[shape][cell] >> 1;

  for (const wing of WINGS) {
    state.setX(wing.slot, state.getX(CENTER));
    state.setY(wing.slot, state.getY(CENTER));
    state.setZ(wing.slot, state.getZ(CENTER));

    // pixelRow is the middle of a shape
    const isHidden = column < 0 || row < 0 || column + wing.column < 0;
    state.pixelColumn[wing.slot] = isHidden ? -1 : column + wing.column;
    state.pixelRow[wing.slot] = isHidden ? -1 : Math.max(
      0, row - halfHeight(ShapeType.StarbaseCenter) + 4 + halfHeight(wing.shape));
  }
}

/**
 * Check docking conditions and update docking state each frame.
 * Called from game loop Phase 21.
 */
export function updateDocking(state: GameState): void {
  if (!state.isStarbaseSector || state.isGameOver) return;

  // The starbase is no longer on the chart (asm lines 6181-6197)
  if (state.galaxyMap[state.currentSector] !== 5) {
    destroyStarbase(state);
    return;
  }

  // Keep a minimum distance to the starbase (asm lines 6200-6206)
  if (state.obj.zHi[CENTER] === 0 && state.obj.zLo[CENTER] < MIN_STARBASE_Z) {
    state.obj.zLo[CENTER]++;
  }

  if (!isInDockingRange(state)) {
    if (state.dockState === DockState.OrbitEstablished ||
        state.dockState === DockState.ReturnTransferVessel) {
      state.newTitlePhrase = 0x1F; // "DOCKING ABORTED"
    }
    state.dockState = DockState.NotDocked;
    return;
  }

  switch (state.dockState) {
    case DockState.NotDocked:
      state.dockState = DockState.OrbitEstablished;
      state.newTitlePhrase = 0x1C; // "ORBIT ESTABLISHED"
      break;
    case DockState.OrbitEstablished:
      launchTransferVessel(state);
      break;
    case DockState.ReturnTransferVessel:
      // The vessel has arrived once it is behind our ship (asm lines 6286-6287)
      if (state.obj.zSign[VESSEL] !== POS_SIGN_POS) completeTransfer(state);
      break;
    case DockState.TransferComplete:
      // Nothing to do — stay docked
      break;
  }
}

/** Starbase centred, close, in the upper screen half, and our ship stopped (asm lines 6209-6231) */
function isInDockingRange(state: GameState): boolean {
  // In this view the ROM's pixel positions show the z-x plane, outside the docking window
  if (state.viewMode === ViewMode.LongRangeScan) return false;

  const column = state.pixelColumn[CENTER];
  const row = state.pixelRow[CENTER];
  return column >= DOCK_COLUMN_MIN && column <= DOCK_COLUMN_MAX &&
    row >= DOCK_ROW_MIN && row <= DOCK_ROW_MAX &&
    state.obj.zSign[CENTER] === POS_SIGN_POS && state.obj.zHi[CENTER] < 2 &&
    state.obj.ySign[CENTER] === POS_SIGN_POS && state.obj.yHi[CENTER] === 0 &&
    state.velocityLo === 0 && state.newVelocity === 0;
}

/** The whole starbase explodes, wherever it was hit */
function destroyStarbase(state: GameState): void {
  initExplosion(state, CENTER);
  state.soundQueue.push({ type: 'noise', pattern: NoisePattern.ShieldExplosion });
  for (let i = 0; i <= CENTER; i++) removeTarget(state, i);
  state.isStarbaseSector = false;
  state.dockState = DockState.NotDocked;
}

/** Launch transfer vessel from starbase. */
function launchTransferVessel(state: GameState): void {
  // Wait until "ORBIT ESTABLISHED" and "STANDBY" were shown (asm lines 6257-6261)
  state.queuedTitlePhrase = 0;
  if (state.titleLifetime > 0) return;

  // Position behind starbase
  state.setX(VESSEL, coordFromSigned(0));
  state.setY(VESSEL, coordFromSigned(0x100));
  state.setZ(VESSEL, coordFromSigned(0x1000));

  // Velocity toward player
  state.obj.xVel[VESSEL] = 1;
  state.obj.yVel[VESSEL] = NEG | 1;
  state.obj.zVel[VESSEL] = NEG | 7;

  state.shapeType[VESSEL] = ShapeType.TransferVessel;
  state.dockState = DockState.ReturnTransferVessel;
}

/** Complete the docking transfer — repair, refuel and send the vessel back. */
function completeTransfer(state: GameState): void {
  state.dockState = DockState.TransferComplete;

  state.energyHi = 0x99;
  state.energyLo = 0x99;
  repairAllSubsystems(state);

  // Back toward the starbase (asm lines 6307-6312)
  state.obj.xVel[VESSEL] = NEG | 1;
  state.obj.yVel[VESSEL] = 1;
  state.obj.zVel[VESSEL] = 7;

  state.newTitlePhrase = 0x21; // "TRANSFER COMPLETE"
  state.soundQueue.push({ type: 'beep', pattern: BeepPattern.Acknowledge });
}
