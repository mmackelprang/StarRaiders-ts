/**
 * 33-phase main game loop — mirrors GAMELOOP at asm lines 2962-4000+.
 *
 * Each RAF tick executes one full iteration of this loop.
 * Phases are executed sequentially; later phases will be filled in
 * as more game systems are implemented.
 */

import { GameState } from './GameState';
import { ViewMode, ShapeType } from '../types';
import { rotate } from '../math/Rotation';
import { projection } from '../math/Projection';
import {
  PF_CENTER_X, PF_CENTER_Y, PF_WIDTH, PF_HEIGHT,
  NUM_PLAYER_OBJECTS, NUMSPCOBJ_NORM,
} from '../constants';
import { Coordinate, coordAbsolute, moveCoord } from '../math/PositionVector';
import { velToSigned } from '../math/FixedPoint';
import {
  updateTorpedoes, checkCollisions, processHit, updateExplosion,
  checkZylonHit, processPlayerHit,
  isTorpedoInFlight, isEmptyTarget,
} from '../game/Combat';
import { updateDocking } from '../game/Docking';
import { maneuverZylons } from '../game/Maneuver';
import { updateHyperwarp } from '../game/Hyperwarp';
import { updateGalaxyMovement } from '../game/GalaxyMap';

export class GameLoop {
  constructor(
    private state: GameState,
  ) {}

  /** Execute one complete game loop iteration */
  tick(): void {
    const s = this.state;

    if (s.isPaused) return;

    // Phase 1: Sync with VBI (simulated — we're already frame-locked)
    s.isVbiSync = false;

    // Phase 2: Erase old PLAYFIELD objects (handled by renderer clearing)

    // Phase 3: Draw updated PLAYFIELD objects (handled by renderer)

    // Phase 4: Clear center rectangle if idle (TODO: demo mode)

    // Phase 5: Clear all PLAYER shapes (handled by renderer)

    // Phase 6-7: Update PLAYER positions and shapes (TODO: Phase 4)

    // Phase 8: Rotate star field based on joystick input
    // (Skipped in Galactic Chart view)
    // This is done externally when input is processed

    // Phase 9: Apply forward velocity (z-movement) to all objects
    this.applyForwardMotion();

    // Phase 10 (asm): Add each object's own velocity to its position
    this.applyObjectVelocities();

    // Phase 10: Project all visible objects to screen coordinates
    this.projectAllObjects();

    // Phase 10b: Replace stars that left the view
    this.recycleStars();

    // Phase 11-12: Update object brightness based on range
    // (TODO: Phase 3)

    // Phase 13: Update velocity (accelerate/decelerate toward newVelocity)
    this.updateVelocity();

    // Phase 14-15: Handle keyboard/joystick input
    // (Handled externally by InputState)

    // Phase 16-18: Handle function keys (START/SELECT)
    // (TODO: Phase 3)

    // Phase 19: Handle hyperwarp
    updateHyperwarp(s);

    // Phase 20: Handle combat / collision detection
    updateTorpedoes(s);
    const hitTarget = checkCollisions(s);
    if (hitTarget >= 0) {
      processHit(s, hitTarget);
    }

    // Phase 20b: Check Zylon torpedo hitting player
    if (checkZylonHit(s)) {
      processPlayerHit(s);
    }

    // Phase 21: Handle docking
    updateDocking(s);

    // Phase 22: Update energy drain
    this.drainEnergy();

    // Phase 23: Update HUD panel (TODO: Phase 5)

    // Phase 24: Update title message lifetime
    this.updateTitle();

    // Phase 25: Update Zylon movement on Galactic Chart
    updateGalaxyMovement(s);

    // Phase 26: Update star date clock
    this.updateClock();

    // Phase 27-28: Handle explosion lifecycle
    updateExplosion(s);

    // Phase 29: Maneuver Zylon ships
    maneuverZylons(s);

    // Phase 30: Update attack computer display (TODO: Phase 7)

    // Phase 31: Handle red alert flash (TODO: Phase 11)

    // Phase 32: Update counters
    s.count8 = (s.count8 + 1) & 7;
    s.count256 = (s.count256 + 1) & 0xFF;

    // Phase 33: Set VBI sync flag
    s.isVbiSync = true;
  }

  /**
   * Phase 9: Apply forward motion — subtract ship velocity from all objects' z.
   * Asm reference: lines 3419-3439.
   */
  private applyForwardMotion(): void {
    const s = this.state;
    const velocity = (s.velocityHi << 8) | s.velocityLo;
    if (velocity === 0) return;

    for (let i = 0; i <= s.maxSpaceObjIndex; i++) {
      const isPlayer = i < NUM_PLAYER_OBJECTS;
      // BUG at $A3C1: PLAYERs with photon torpedo shape skip forward motion.
      // Faithfully replicated per plan
      if (isPlayer && s.shapeType[i] === ShapeType.PhotonTorpedo) continue;
      if (isEmptyTarget(s, i)) continue;
      s.setZ(i, moveCoord(s.getZ(i), -velocity, isPlayer));
    }
  }

  /**
   * Phase 10 (asm): Add each object's own velocity to its position.
   * Stars (indices 5..16) don't move by themselves. Asm reference: lines 3441-3478.
   */
  private applyObjectVelocities(): void {
    const s = this.state;
    for (let i = 0; i <= s.maxSpaceObjIndex; i++) {
      const isPlayer = i < NUM_PLAYER_OBJECTS;
      if (!isPlayer && i < NUMSPCOBJ_NORM) continue;
      if (isEmptyTarget(s, i)) continue;
      s.setZ(i, moveCoord(s.getZ(i), velToSigned(s.obj.zVel[i]), isPlayer));
      s.setX(i, moveCoord(s.getX(i), velToSigned(s.obj.xVel[i]), isPlayer));
      // BUG at $A419: the loop ends 3 components early, so objects 46..48 keep their y
      if (i >= 46) continue;
      s.setY(i, moveCoord(s.getY(i), velToSigned(s.obj.yVel[i]), isPlayer));
    }
  }

  /** Phase 10: Project all objects to screen coordinates */
  private projectAllObjects(): void {
    const s = this.state;
    if (s.viewMode === ViewMode.GalacticChart || s.viewMode === ViewMode.LongRangeScan) {
      return;
    }

    for (let i = 0; i <= s.maxSpaceObjIndex; i++) {
      // Skip if z is behind us (wrong sign for current view)
      const zSign = s.obj.zSign[i];
      const inFront = (s.viewMode === ViewMode.Front) ? (zSign === 1) : (zSign === 0);
      // Spent torpedoes stay hidden until their slot is reused
      const isSpentTorpedo = (i === 3 || i === 4) &&
        s.shapeType[i] === ShapeType.PhotonTorpedo && !isTorpedoInFlight(s, i - 3);
      if (!inFront || isSpentTorpedo) {
        s.pixelColumn[i] = -1; // Off-screen
        s.pixelRow[i] = -1;
        continue;
      }

      // DIVIDEND = ABS(x), ABS(y): negative coordinates are two's complement
      // (asm lines 3521-3552). -65536 wraps to 0 in 16 bits, as in the original.
      const absX = coordAbsolute(s.getX(i)) & 0xFFFF;
      const absY = coordAbsolute(s.getY(i)) & 0xFFFF;

      // Project x → column
      const colOffset = projection(
        absX >> 8, absX & 0xFF,
        s.obj.zHi[i], s.obj.zLo[i],
        s.obj.zSign[i],
        s.viewMode as ViewMode.Front | ViewMode.Aft,
      );

      if (colOffset === 255) {
        s.pixelColumn[i] = -1;
        s.pixelRow[i] = -1;
        continue;
      }

      // Project y → row
      const rowOffset = projection(
        absY >> 8, absY & 0xFF,
        s.obj.zHi[i], s.obj.zLo[i],
        s.obj.zSign[i],
        s.viewMode as ViewMode.Front | ViewMode.Aft,
      );

      if (rowOffset === 255) {
        s.pixelColumn[i] = -1;
        s.pixelRow[i] = -1;
        continue;
      }

      // Convert to screen coordinates
      // x: positive sign → right of center, negative → left
      if (s.obj.xSign[i] === 1) {
        s.pixelColumn[i] = PF_CENTER_X + colOffset;
      } else {
        s.pixelColumn[i] = PF_CENTER_X - colOffset;
      }

      // y: positive sign → above center, negative → below
      if (s.obj.ySign[i] === 1) {
        s.pixelRow[i] = PF_CENTER_Y - rowOffset; // Y is inverted on screen
      } else {
        s.pixelRow[i] = PF_CENTER_Y + rowOffset;
      }
    }
  }

  /** Phase 13: Accelerate/decelerate toward target velocity */
  private updateVelocity(): void {
    const s = this.state;
    if (s.velocityLo < s.newVelocity) {
      s.velocityLo++;
    } else if (s.velocityLo > s.newVelocity) {
      s.velocityLo--;
    }
  }

  /** Phase 26: Update star date clock */
  private updateClock(): void {
    const s = this.state;
    s.clockTimer--;
    if (s.clockTimer < 0) {
      s.clockTimer = 40;
      // Increment star date (handled by panel update)
    }
  }

  /**
   * Replace stars that left the view: behind the ship, beyond the screen edge
   * or (Aft view) more than 4096 KM away.
   * Asm reference: SCREENCOLUMN/SCREENROW at lines 9408-9520, and lines 3797-3800.
   */
  private recycleStars(): void {
    const s = this.state;
    if (s.viewMode !== ViewMode.Front && s.viewMode !== ViewMode.Aft) return;

    for (let i = NUM_PLAYER_OBJECTS; i < NUMSPCOBJ_NORM; i++) {
      const col = s.pixelColumn[i];
      const row = s.pixelRow[i];
      const isOffScreen = col < 0 || col >= PF_WIDTH || row < 0 || row >= PF_HEIGHT;
      const isTooFar = s.viewMode === ViewMode.Aft && s.obj.zHi[i] < 0xF0;
      if (isOffScreen || isTooFar) s.initStar(i);
    }
  }

  /**
   * Phase 22: Drain energy from active systems.
   * Life support always drains 1 per frame. Additional drains from
   * shields, attack computer, and engines accumulate in energyCount.
   * When energyCount overflows 255, one BCD energy unit is consumed.
   */
  private drainEnergy(): void {
    const s = this.state;
    if (s.isGameOver) return;

    const totalDrain = 1 + s.drainShields + s.drainAttComp + s.drainEngines;
    s.energyCount += totalDrain;

    // Check for overflow (consume one BCD energy unit per overflow)
    while (s.energyCount >= 256) {
      s.energyCount -= 256;

      // BCD subtract 1 from energy
      let lo = s.energyLo;
      let hi = s.energyHi;

      // Decrement low byte (BCD)
      const onesDigit = lo & 0x0F;
      const tensDigit = (lo >> 4) & 0x0F;
      const hundDigit = hi & 0x0F;
      const thouDigit = (hi >> 4) & 0x0F;

      let total = thouDigit * 1000 + hundDigit * 100 + tensDigit * 10 + onesDigit;
      total--;

      if (total <= 0) {
        s.energyHi = 0x00;
        s.energyLo = 0x00;
        s.isGameOver = true;
        return;
      }

      // Convert back to BCD
      const t = Math.floor(total / 1000) % 10;
      const h = Math.floor(total / 100) % 10;
      const te = Math.floor(total / 10) % 10;
      const o = total % 10;
      s.energyHi = (t << 4) | h;
      s.energyLo = (te << 4) | o;
    }
  }

  /** Phase 24: Update title message lifetime */
  private updateTitle(): void {
    const s = this.state;

    // Pick up new title phrase
    if (s.newTitlePhrase !== 0xFF) {
      s.titlePhrase = s.newTitlePhrase;
      s.titleLifetime = 60; // ~1 second at 60fps
      s.newTitlePhrase = 0xFF;
    }

    // Count down lifetime
    if (s.titleLifetime > 0) {
      s.titleLifetime--;
      if (s.titleLifetime === 0) {
        s.titlePhrase = 0xFF; // Hide title
      }
    }
  }

  /**
   * Rotate all space objects by joystick input.
   * Called externally after input processing.
   * Asm: Game loop Phase 8.
   */
  rotateField(joystickX: number, joystickY: number): void {
    const s = this.state;
    if (s.viewMode === ViewMode.GalacticChart) return;

    // Horizontal rotation (around Y axis): affects x and z
    if (joystickX !== 0) {
      let delta = joystickX > 0 ? 0x01 : 0xFF; // right=+1, left=-1
      // Toggle for initial call (the subroutine toggles again internally)
      delta = (delta ^ 0xFF) & 0xFF;

      for (let i = 0; i <= s.maxSpaceObjIndex; i++) {
        if (isEmptyTarget(s, i)) continue;
        const xCoord: Coordinate = { sign: s.obj.xSign[i], hi: s.obj.xHi[i], lo: s.obj.xLo[i] };
        const zCoord: Coordinate = { sign: s.obj.zSign[i], hi: s.obj.zHi[i], lo: s.obj.zLo[i] };

        // Rotate x using z, then z using new x
        const [newX, delta2] = rotate(xCoord, zCoord, delta);
        const [newZ] = rotate(zCoord, newX, delta2);

        s.obj.xSign[i] = newX.sign; s.obj.xHi[i] = newX.hi; s.obj.xLo[i] = newX.lo;
        s.obj.zSign[i] = newZ.sign; s.obj.zHi[i] = newZ.hi; s.obj.zLo[i] = newZ.lo;
      }
    }

    // Vertical rotation (around X axis): affects y and z
    if (joystickY !== 0) {
      let delta = joystickY > 0 ? 0x01 : 0xFF; // up=+1, down=-1
      delta = (delta ^ 0xFF) & 0xFF;

      for (let i = 0; i <= s.maxSpaceObjIndex; i++) {
        if (isEmptyTarget(s, i)) continue;
        const yCoord: Coordinate = { sign: s.obj.ySign[i], hi: s.obj.yHi[i], lo: s.obj.yLo[i] };
        const zCoord: Coordinate = { sign: s.obj.zSign[i], hi: s.obj.zHi[i], lo: s.obj.zLo[i] };

        const [newY, delta2] = rotate(yCoord, zCoord, delta);
        const [newZ] = rotate(zCoord, newY, delta2);

        s.obj.ySign[i] = newY.sign; s.obj.yHi[i] = newY.hi; s.obj.yLo[i] = newY.lo;
        s.obj.zSign[i] = newZ.sign; s.obj.zHi[i] = newZ.hi; s.obj.zLo[i] = newZ.lo;
      }
    }
  }
}
