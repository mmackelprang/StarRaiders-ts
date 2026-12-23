import { beforeEach, describe, expect, it } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { autoLockOn, clearSector, isVisibleZylon, toggleGod } from '../../src/game/GodMode';
import { processCommands } from '../../src/game/Commands';
import { isLockedOn, LOCK_ON } from '../../src/game/AttackComputer';
import { checkZylonHit, fireTorpedo, isEmptyTarget, processHit, processPlayerHit } from '../../src/game/Combat';
import { coordFromSigned, coordToSigned } from '../../src/math/PositionVector';
import { applyDamage } from '../../src/game/Damage';
import { subtractEnergy } from '../../src/game/Energy';
import { updateGalaxyMovement } from '../../src/game/GalaxyMap';
import { engageHyperwarp } from '../../src/game/Hyperwarp';
import { GameLoop } from '../../src/core/GameLoop';
import { seedRandom } from '../../src/math/FixedPoint';
import { POS_SIGN_POS } from '../../src/constants';
import { BeepPattern, GameCommand, HitBadness, MissionLevel, NoisePattern, ShapeType, SubSystem, ViewMode } from '../../src/types';

describe('god mode', () => {
  it('toggleGod flips the flag and beeps', () => {
    const state = new GameState();
    expect(state.godMode).toBe(false);
    toggleGod(state);
    expect(state.godMode).toBe(true);
    expect(state.soundQueue).toEqual([{ type: 'beep', pattern: BeepPattern.Acknowledge }]);
    state.soundQueue = [];
    toggleGod(state);
    expect(state.godMode).toBe(false);
    expect(state.soundQueue).toEqual([{ type: 'beep', pattern: BeepPattern.Acknowledge }]);
  });

  it('turning on repairs all subsystems; turning off keeps current damage', () => {
    const state = new GameState();
    state.subsystemDamage[SubSystem.Engines] = 2;
    state.subsystemDamage[SubSystem.Computer] = 1;
    toggleGod(state);
    expect(Array.from(state.subsystemDamage)).toEqual([0, 0, 0, 0, 0, 0]);

    state.subsystemDamage[SubSystem.Shields] = 1;
    toggleGod(state);
    expect(state.godMode).toBe(false);
    expect(state.subsystemDamage[SubSystem.Shields]).toBe(1);
  });

  it('godMode survives state.reset()', () => {
    const state = new GameState();
    toggleGod(state);
    state.reset();
    expect(state.godMode).toBe(true);
  });
});

describe('god mode survival (G1, G2, G3, G6)', () => {
  const newGame = (god: boolean) => {
    seedRandom(1);
    const state = new GameState();
    state.reset();
    state.godMode = god;
    return state;
  };

  it('energy does not fall, even from 0', () => {
    const state = newGame(true);
    state.energyHi = 0x00;
    state.energyLo = 0x00;
    const score = state.score;
    subtractEnergy(state, 100);
    expect(state.isGameOver).toBe(false);
    expect([state.energyHi, state.energyLo]).toEqual([0, 0]);
    expect(state.score).toBe(score);
  });

  it('without god mode, energy below 0 ends the mission', () => {
    const state = newGame(false);
    state.energyHi = 0x00;
    state.energyLo = 0x00;
    subtractEnergy(state, 100);
    expect(state.isGameOver).toBe(true);
  });

  /** A live Zylon torpedo in slot 2, right at our ship */
  const torpedoAtShip = (state: GameState) => {
    state.zylonTorpedoLife = 40;
    state.obj.zSign[2] = POS_SIGN_POS;
    state.obj.zHi[2] = 1;
    state.obj.xHi[2] = 0;
    state.obj.yHi[2] = 0;
  };

  it('hit with shields down neither ends the mission nor costs energy or systems', () => {
    const state = newGame(true);
    state.missionLevel = MissionLevel.Commander;
    torpedoAtShip(state);
    state.shieldsColor = 0;
    const energy = [state.energyHi, state.energyLo];
    processPlayerHit(state);
    expect(state.isGameOver).toBe(false);
    expect([state.energyHi, state.energyLo]).toEqual(energy);
    expect(Array.from(state.subsystemDamage)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(state.hitBadness).toBe(HitBadness.ShieldsHit);
    expect(state.zylonTorpedoLife).toBe(0); // The torpedo is gone
    expect(state.explLife).toBeGreaterThan(0); // and explodes
    expect(state.soundQueue).not.toContainEqual({ type: 'shipDestroyed' });
  });

  it('hit with shields up costs neither energy nor systems', () => {
    const state = newGame(true);
    state.missionLevel = MissionLevel.Commander;
    for (let i = 0; i < 50; i++) {
      torpedoAtShip(state);
      state.shieldsColor = 0xA0;
      processPlayerHit(state);
    }
    expect([state.energyHi, state.energyLo]).toEqual([0x99, 0x99]);
    expect(Array.from(state.subsystemDamage)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(state.hitBadness).toBe(HitBadness.ShieldsHit);
  });

  it('a meteor that hits with shields down does no harm; without god mode it ends the mission', () => {
    for (const god of [true, false]) {
      const state = newGame(god);
      state.missionLevel = MissionLevel.Commander;
      state.shapeType[2] = ShapeType.Meteor;
      state.setX(2, coordFromSigned(0));
      state.setY(2, coordFromSigned(0));
      state.setZ(2, coordFromSigned(1)); // z = 0 would mark the slot empty
      state.zylonTorpedoLife = 60; // METEOR_LIFE, as Maneuver.ts:85 sets it
      state.shieldsColor = 0;
      const energy = [state.energyHi, state.energyLo];
      expect(checkZylonHit(state)).toBe(true);
      processPlayerHit(state);
      expect(state.isGameOver).toBe(!god);
      if (god) {
        expect([state.energyHi, state.energyLo]).toEqual(energy);
        expect(Array.from(state.subsystemDamage)).toEqual([0, 0, 0, 0, 0, 0]);
      }
    }
  });

  it('own torpedo on a starbase leaves it on the chart', () => {
    for (const god of [true, false]) {
      const state = newGame(god);
      state.isStarbaseSector = true;
      state.galaxyMap[state.currentSector] = 5;
      state.isTracking = 1;
      const score = state.score;
      processHit(state, 0);
      expect(state.isTracking).toBe(0);
      expect(state.galaxyMap[state.currentSector]).toBe(god ? 5 : 0);
      expect(state.score).toBe(god ? score : score - 3);
    }
  });

  it('a surrounded starbase survives the map turn', () => {
    const BASE = 0x35;
    for (const god of [true, false]) {
      const state = newGame(god);
      state.galaxyMap.fill(0);
      state.galaxyMap[BASE] = 5;
      for (const offset of [-1, 1, -16, 16]) state.galaxyMap[BASE + offset] = 1;
      state.zylonUnitTimer = 0;
      state.clockTimer = 0;
      updateGalaxyMovement(state);
      expect(state.galaxyMap[BASE] === 5).toBe(god);
      expect(state.starbasesDestroyed).toBe(god ? 0 : 1);
      expect(state.newTitlePhrase === 0x15).toBe(!god); // "STARBASE DESTROYED"
    }
  });

  it('applyDamage does nothing', () => {
    const state = newGame(true);
    state.missionLevel = MissionLevel.Commander;
    state.zylonTorpedoLife = 40;
    for (let i = 0; i < 50; i++) applyDamage(state);
    expect(Array.from(state.subsystemDamage)).toEqual([0, 0, 0, 0, 0, 0]);
  });
});

describe('god mode exact hyperwarp (G7)', () => {
  const ROW = 0x47;
  const COLUMN = 0x54;
  const CHOSEN = (ROW & 0x70) | (COLUMN >>> 3); // 0x4A

  /** A Warrior mission, where the marker veers and the other views warp blind, ready to warp */
  const engaged = (god: boolean, view: ViewMode) => {
    seedRandom(1);
    const state = new GameState();
    state.reset();
    state.godMode = god;
    state.missionLevel = MissionLevel.Warrior;
    state.galaxyMap.fill(0);
    state.galaxyMap[0] = 1; // The mission goes on
    state.warpArrivalRow = ROW;
    state.warpArrivalColumn = COLUMN;
    state.viewMode = view;
    engageHyperwarp(state);
    return { state, loop: new GameLoop(state) };
  };

  const finish = (state: GameState, loop: GameLoop) => {
    for (let f = 0; f < 2000 && state.warpState !== 0; f++) loop.tick();
    expect(state.warpState).toBe(0);
  };

  const VIEWS = [ViewMode.Front, ViewMode.Aft, ViewMode.LongRangeScan, ViewMode.GalacticChart];

  it('warp lands on the chosen sector in front, aft, scan and chart views', () => {
    for (const view of VIEWS) {
      const { state, loop } = engaged(true, view);
      expect(state.veerMask).toBe(0);
      finish(state, loop);
      expect([state.warpDepartureRow, state.warpDepartureColumn, state.currentSector])
        .toEqual([ROW, COLUMN, CHOSEN]);
    }
  });

  it('without god mode, the warp arrives elsewhere in every view', () => {
    for (const view of VIEWS) {
      const { state, loop } = engaged(false, view);
      expect(state.veerMask).not.toBe(0);
      finish(state, loop);
      expect([state.warpDepartureRow, state.warpDepartureColumn]).not.toEqual([ROW, COLUMN]);
    }
  });

  it('turning god on mid-warp freezes the arrival where it is', () => {
    const { state, loop } = engaged(false, ViewMode.Aft);
    for (let f = 0; f < 200 && state.warpArrivalRow === ROW && state.warpArrivalColumn === COLUMN; f++) {
      loop.tick();
    }
    expect(state.warpState).toBe(0x7F); // Still engaged
    expect([state.warpArrivalRow, state.warpArrivalColumn]).not.toEqual([ROW, COLUMN]);

    state.godMode = true;
    const row = state.warpArrivalRow;
    const column = state.warpArrivalColumn;
    finish(state, loop);
    expect([state.warpDepartureRow, state.warpDepartureColumn, state.currentSector])
      .toEqual([row, column, (row & 0x70) | (column >>> 3)]);
  });
});

describe('god mode auto lock-on and sure hits (G5)', () => {
  let state: GameState;
  let loop: GameLoop;

  /** A Zylon sector with the attack computer on, the ship at rest */
  const setUp = (god: boolean) => {
    seedRandom(5);
    state = new GameState();
    state.reset();
    state.godMode = god;
    state.newVelocity = 0;
    state.drainAttComp = 2;
    state.galaxyMap.fill(0);
    state.galaxyMap[0] = 1; // The mission goes on
    state.galaxyMap[state.currentSector] = 2;
    loop = new GameLoop(state);
  };

  const put = (i: number, x: number, y: number, z: number, shape = ShapeType.ZylonFighter) => {
    state.shapeType[i] = shape;
    state.setX(i, coordFromSigned(x));
    state.setY(i, coordFromSigned(y));
    state.setZ(i, coordFromSigned(z));
    state.obj.xVel[i] = state.obj.yVel[i] = state.obj.zVel[i] = 0;
  };

  /** Off to the side: the ROM's blip is far from the middle of the display */
  const OFF_CENTRE: [number, number, number] = [1200, -700, 2560];

  /** Fire at lock-on, then fly until the torpedo is spent */
  const fireAndFly = () => {
    const barrel = state.barrelNr;
    expect(fireTorpedo(state)).toBe(true);
    expect(state.isTracking).toBe(1);
    for (let i = 0; i < 300 && state.torpedoLife[barrel] > 0; i++) loop.tick();
  };

  beforeEach(() => setUp(true));

  it('a visible Zylon is locked on', () => {
    put(0, 0, 0, 2560);
    loop.tick();
    expect(isVisibleZylon(state, 0)).toBe(true);
    expect(isLockedOn(state)).toBe(true);
    expect(state.plTracked).toBe(0);
  });

  it('a Zylon off to the side and far away is still locked on', () => {
    put(0, 2500, 1500, 0x1C00); // Still drawn, below 0x2000 KM
    loop.tick();
    expect(isVisibleZylon(state, 0)).toBe(true);
    expect(state.lockOnMarkers).toBe(LOCK_ON.x | LOCK_ON.y | LOCK_ON.z);
    expect(state.lockOnLife).toBe(0);
    // The ROM would not lock it
    setUp(false);
    put(0, 2500, 1500, 0x1C00);
    for (let i = 0; i < 30; i++) loop.tick();
    expect(isLockedOn(state)).toBe(false);
  });

  it('a Zylon too far away to be drawn is not locked on, as at its spawn range', () => {
    for (const z of [0x2000, 0x3000, 0x7100, 0x7300]) {
      setUp(true);
      put(0, 0, 0, z);
      loop.tick();
      expect(state.pixelColumn[0]).toBeGreaterThanOrEqual(0); // Projected, but not drawn
      expect(isVisibleZylon(state, 0)).toBe(false);
      expect(isLockedOn(state)).toBe(false);
    }
  });

  it('with a far, undrawn ship tracked, the near drawn one is locked on and killed', () => {
    state.drainAttComp = 0; // So that the tracking computer does not choose
    put(0, 0, 0, 0x7300);
    put(1, 800, -400, 2560);
    state.plTracked = 0;
    loop.tick();
    expect(state.plTracked).toBe(1);
    expect(isLockedOn(state)).toBe(true);
    fireAndFly();
    expect(state.killCount).toBe(1);
    expect(state.obj.zHi[0]).not.toBe(0); // The far ship lives on
  });

  it('locks on with the attack computer off, and in the aft view', () => {
    state.drainAttComp = 0;
    state.viewMode = ViewMode.Aft;
    put(1, -900, 400, -3000);
    loop.tick();
    expect(isLockedOn(state)).toBe(true);
    expect(state.plTracked).toBe(1);
  });

  it('takes the nearest visible Zylon, but leaves a choice made with M alone', () => {
    state.drainAttComp = 0; // So that the tracking computer does not choose
    put(0, 0, 0, -2000); // Behind: not visible in the front view
    put(1, 500, 0, 3000);
    state.plTracked = 0;
    loop.tick();
    expect(state.plTracked).toBe(1);

    put(0, 300, 0, 4000);
    put(1, 500, 0, 2500);
    state.plTracked = 3; // The warp marker, after a warp
    loop.tick();
    expect(state.plTracked).toBe(1); // The nearer one

    put(0, 300, 0, 2000);
    put(1, 500, 0, 3000);
    state.plTracked = 1; // Chosen with M, and still visible
    loop.tick();
    expect(state.plTracked).toBe(1);
  });

  it('a torpedo fired at lock-on kills an off-centre Zylon', () => {
    put(0, ...OFF_CENTRE);
    loop.tick();
    fireAndFly();
    expect(state.killCount).toBe(1);
    expect(state.galaxyMap[state.currentSector]).toBe(1);
  });

  it('a torpedo fired aft kills a Zylon behind us', () => {
    state.viewMode = ViewMode.Aft;
    put(0, -1000, 600, -2800);
    loop.tick();
    fireAndFly();
    expect(state.killCount).toBe(1);
  });

  it('a basestar dies to a locked torpedo', () => {
    put(0, -800, 500, 0x1400, ShapeType.ZylonBasestar);
    loop.tick();
    fireAndFly();
    expect(state.hitTorpedoAge).toBeGreaterThanOrEqual(15); // Too old for a basestar in the ROM
    expect(state.killCount).toBe(1);
  });

  it('the torpedo flies there, it does not jump', () => {
    put(0, ...OFF_CENTRE);
    loop.tick();
    fireTorpedo(state);
    let last = [coordToSigned(state.getX(3)), coordToSigned(state.getY(3)), coordToSigned(state.getZ(3))];
    let steps = 0;
    while (state.killCount === 0 && steps < 255) {
      loop.tick();
      const now = [coordToSigned(state.getX(3)), coordToSigned(state.getY(3)), coordToSigned(state.getZ(3))];
      for (let a = 0; a < 3; a++) expect(Math.abs(now[a] - last[a])).toBeLessThanOrEqual(127);
      last = now;
      steps++;
    }
    expect(state.killCount).toBe(1);
    expect(steps).toBeGreaterThan(10);
  });

  it('turning god off restores ROM lock-on', () => {
    put(0, ...OFF_CENTRE);
    loop.tick();
    expect(isLockedOn(state)).toBe(true);
    toggleGod(state);
    put(0, ...OFF_CENTRE);
    loop.tick();
    expect(isLockedOn(state)).toBe(false);
  });

  it('turning god off mid-flight leaves the torpedo to the ROM homing', () => {
    put(0, ...OFF_CENTRE);
    loop.tick();
    fireTorpedo(state);
    loop.tick();
    toggleGod(state);
    const z = state.obj.zVel[3];
    loop.tick();
    expect(state.obj.zVel[3]).toBe(z); // Nothing sets the z-velocity any more
    expect(state.isTracking).toBe(1);
  });

  it('without god mode, an off-centre Zylon is not locked and the torpedo misses', () => {
    setUp(false);
    put(0, ...OFF_CENTRE);
    loop.tick();
    expect(isLockedOn(state)).toBe(false);
    fireTorpedo(state);
    expect(state.isTracking).toBe(0);
    for (let i = 0; i < 300 && state.torpedoLife[0] + state.torpedoLife[1] > 0; i++) loop.tick();
    expect(state.killCount).toBe(0);
  });

  it('does nothing in a starbase sector or during a warp', () => {
    for (const change of [{ isStarbaseSector: true }, { warpState: 0x7F as const }]) {
      setUp(true);
      Object.assign(state, change);
      put(0, 0, 0, 2560);
      state.lockOnMarkers = 0;
      autoLockOn(state);
      expect(state.lockOnMarkers).toBe(0);
    }
  });
});

describe('god mode clear sector (G8)', () => {
  let state: GameState;

  /** A sector of 3 Zylons, two of them in slots 0-1, and one more sector elsewhere */
  const setUp = (god: boolean) => {
    seedRandom(7);
    state = new GameState();
    state.reset();
    state.godMode = god;
    state.galaxyMap.fill(0);
    state.galaxyMap[0] = 2; // The mission goes on
    state.currentSector = 40;
    state.galaxyMap[40] = 3;
    for (const i of [0, 1]) {
      state.shapeType[i] = ShapeType.ZylonFighter;
      state.setX(i, coordFromSigned(300 * i));
      state.setY(i, coordFromSigned(0));
      state.setZ(i, coordFromSigned(2000 + 500 * i));
    }
    state.isTracking = 1;
  };

  beforeEach(() => setUp(true));

  it('clears a 3-ship sector', () => {
    const { score, killCount } = state;
    clearSector(state);
    expect(state.galaxyMap[40]).toBe(0);
    expect(isEmptyTarget(state, 0)).toBe(true);
    expect(isEmptyTarget(state, 1)).toBe(true);
    expect(state.score).toBe(score + 18);
    expect(state.killCount).toBe(killCount + 3);
    expect(state.isTracking).toBe(0);
    expect(state.explLife).toBe(0x80);
    expect(state.isGameOver).toBe(false);
    expect(state.soundQueue).toContainEqual({ type: 'noise', pattern: NoisePattern.ZylonExplosion });
  });

  it('ends the mission on the last Zylons, once', () => {
    state.galaxyMap[0] = 0;
    // A Zylon torpedo is in flight
    state.shapeType[2] = ShapeType.PhotonTorpedo;
    state.zylonTorpedoLife = 40;
    state.setZ(2, coordFromSigned(1000));
    clearSector(state);
    expect(state.isGameOver).toBe(true);
    expect(state.missionResult?.reason).toBe('complete');
    const result = state.missionResult;
    clearSector(state);
    expect(state.missionResult).toBe(result);
  });

  it('does nothing in a starbase or empty sector, or in warp, or with god off', () => {
    const cases: [string, () => void][] = [
      ['starbase', () => { state.galaxyMap[40] = 5; state.isStarbaseSector = true; }],
      ['empty', () => { state.galaxyMap[40] = 0; }],
      ['warp', () => { state.warpState = 0x7F; }],
      ['god off', () => { state.godMode = false; }],
    ];
    for (const [, change] of cases) {
      setUp(true);
      change();
      const map = Array.from(state.galaxyMap);
      const { score, killCount } = state;
      clearSector(state);
      expect(Array.from(state.galaxyMap)).toEqual(map);
      expect(isEmptyTarget(state, 0)).toBe(false);
      expect(isEmptyTarget(state, 1)).toBe(false);
      expect([state.score, state.killCount, state.explLife, state.isTracking]).toEqual([score, killCount, 0, 1]);
      expect(state.soundQueue).not.toContainEqual({ type: 'noise', pattern: NoisePattern.ZylonExplosion });
    }
  });

  it('B with god on gives no WHATS WRONG', () => {
    const phrase = state.newTitlePhrase;
    processCommands(state, [GameCommand.ClearSector]);
    expect(state.newTitlePhrase).toBe(phrase);
    expect(state.galaxyMap[40]).toBe(0);
  });
});
