import { beforeEach, describe, expect, it } from 'vitest';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { LOCK_ON } from '../../src/game/AttackComputer';
import { fireTorpedo, processHit } from '../../src/game/Combat';
import { controlShip, processCommands } from '../../src/game/Commands';
import { steerTorpedoes } from '../../src/game/Homing';
import { endMission } from '../../src/game/Mission';
import { InputState } from '../../src/input/InputState';
import { seedRandom, velToSigned } from '../../src/math/FixedPoint';
import { coordFromSigned, coordToSigned } from '../../src/math/PositionVector';
import { GameCommand, ShapeType, SubSystem, ViewMode } from '../../src/types';

let state: GameState;
let loop: GameLoop;

beforeEach(() => {
  seedRandom(5);
  state = new GameState();
  state.reset();
  state.newVelocity = 0;
  state.drainAttComp = 2;
  state.galaxyMap.fill(0);
  state.galaxyMap[0] = 1; // The mission goes on
  state.galaxyMap[state.currentSector] = 1;
  loop = new GameLoop(state);
});

const put = (i: number, x: number, y: number, z: number) => {
  if (i < 3) state.shapeType[i] = ShapeType.ZylonFighter;
  state.setX(i, coordFromSigned(x));
  state.setY(i, coordFromSigned(y));
  state.setZ(i, coordFromSigned(z));
  state.obj.xVel[i] = state.obj.yVel[i] = state.obj.zVel[i] = 0;
};
const velocity = (i: number) => [velToSigned(state.obj.xVel[i]) + 0, velToSigned(state.obj.yVel[i]) + 0];
const x = (i: number) => coordToSigned(state.getX(i));

/** One game loop in which no Zylon attacks */
function tick(): void {
  state.count256 = 1;
  loop.tick();
}

/** Tick until the attack computer shows a full lock-on, with the target held in place */
function lockOn(at: [number, number, number] = [450, 400, 2600]) {
  for (let i = 0; i < 30; i++) {
    put(0, ...at);
    tick();
  }
  expect(state.lockOnMarkers).toBe(LOCK_ON.x | LOCK_ON.y | LOCK_ON.z);
}

/** Fly on for up to 60 loops. Returns whether the target at rest was destroyed */
function flyOn(): boolean {
  for (let i = 0; i < 60 && state.killCount === 0; i++) tick();
  return state.killCount > 0;
}

describe('steering (asm lines 5529-5553 and 6684-6697)', () => {
  beforeEach(() => { state.isTracking = 1; state.homingTarget = 0; });

  const steer = (target: [number, number], left: [number, number], right: [number, number]) => {
    for (const [i, place] of [[0, target], [3, left], [4, right]] as const) {
      [state.playerColumn[i], state.playerRow[i]] = place;
    }
    steerTorpedoes(state);
  };

  it.each([
    // The ROM inverts negative differences without adding 1, so they count one less
    [0, 0], [1, -8], [2, -16], [3, -24], [4, -40], [5, -48], [6, -56], [7, -64], [8, -64], [90, -64],
    [-1, 0], [-2, 8], [-3, 16], [-4, 24], [-5, 40], [-6, 48], [-7, 56], [-8, 64], [-90, 64],
  ])('a torpedo %i columns to the right of its target gets x-velocity %i', (columns, expected) => {
    steer([110, 120], [110 + columns, 120], [110, 120]);
    expect(velocity(3)).toEqual([expected, 0]);
    expect(velocity(4)).toEqual([0, 0]);
    steer([110, 120], [110, 120], [110 + columns, 120]);
    expect(velocity(3)).toEqual([0, 0]);
    expect(velocity(4)).toEqual([expected, 0]);
  });

  it.each([[0, 0], [1, 0], [2, 8], [5, 40], [8, 64], [90, 64], [-1, 0], [-8, 0], [-90, 0]])(
    'both rise at the pace of the left torpedo, %i rows below the target: %i. They never dive', (rows, expected) => {
      steer([110, 120], [110, 120 + rows], [110, 50]);
      expect(velocity(3)).toEqual([0, expected]);
      expect(velocity(4)).toEqual([0, expected]);
    });

  it('leaves them alone without tracking, during a warp and in a starbase sector', () => {
    for (const change of [{ isTracking: 0 }, { warpState: 0x7F as const }, { isStarbaseSector: true }]) {
      Object.assign(state, { isTracking: 1, warpState: 0, isStarbaseSector: false }, change);
      steer([110, 100], [150, 150], [150, 150]);
      expect([velocity(3), velocity(4)]).toEqual([[0, 0], [0, 0]]);
    }
  });
});

describe('positions in Player/Missile pixels (asm lines 9408-9522)', () => {
  const noted = (i: number) => [state.playerColumn[i], state.playerRow[i]];
  const see = (px: number, py: number, pz: number) => { put(0, px, py, pz); tick(); return noted(0); };

  it('counts from column 125 and row 122, two rows for each pixel', () => {
    expect(see(0, 0, 2560)).toEqual([125, 121]);
    expect(see(-1, -1, 2560)).toEqual([124, 122]);
    const [column, row] = see(400, 200, 2560);
    expect(column - 125).toBe(state.pixelColumn[0] - 80);
    expect(121 - row).toBe(2 * (48 - state.pixelRow[0]));
  });

  it('puts what cannot be seen into row 251 and keeps its column', () => {
    const [column] = see(400, 0, 2560);
    expect(see(-9000, 0, 2560)).toEqual([column, 251]);
    expect(see(-400, 0, -2560)).toEqual([column, 251]);
  });

  it('follows a spent torpedo too, and shows the chart markers in the chart', () => {
    put(3, 0, 0, 2560);
    state.torpedoLife[0] = 0;
    tick();
    expect(state.pixelColumn[3]).toBe(-1);
    expect(noted(3)).toEqual([125, 121]);
    processCommands(state, [GameCommand.GalacticChartView]);
    tick();
    tick();
    expect(noted(3)).toEqual([state.warpDepartureColumn + 61, state.warpDepartureRow + 63]);
    expect(noted(4)).toEqual([state.warpArrivalColumn + 61, state.warpArrivalRow + 63]);
  });

  it('looks from above in the Long-Range Scan', () => {
    state.viewMode = ViewMode.LongRangeScan;
    see(0x1000, 0, 0x2000);
    const [column, row] = noted(0);
    expect(column - 125).toBe(state.pixelColumn[0] - 80);
    expect(121 - row).toBe(2 * (47 - state.pixelRow[0]));
  });
});

describe('a shot at full lock-on', () => {
  it('hits a target beside the path of the torpedo', () => {
    lockOn();
    fireTorpedo(state);
    expect(flyOn()).toBe(true);
  });

  it('from the right barrel alone rises past the target, as in the ROM, because the left torpedo is out of view', () => {
    state.barrelNr = 1;
    lockOn([0, 0, 2600]);
    fireTorpedo(state);
    for (let i = 0; i < 20; i++) tick();
    expect(coordToSigned(state.getY(4))).toBe(-256 + 20 * 64);
    expect(flyOn()).toBe(false);
  });

  it('flies straight without lock-on, and misses', () => {
    lockOn();
    state.drainAttComp = 0;
    state.lockOnMarkers = LOCK_ON.x | LOCK_ON.y;
    fireTorpedo(state);
    expect(flyOn()).toBe(false);
    expect(x(3)).toBe(-256);
  });

  it('steers from the first loop on, by where the last torpedo of the barrel was (asm lines 3853 and 3906)', () => {
    lockOn([0, 0, 2600]);
    state.playerColumn[3] = 100;
    fireTorpedo(state);
    tick();
    expect(velocity(3)[0]).toBe(64);
  });

  it('does not decide anything while the barrel reloads', () => {
    fireTorpedo(state);
    state.lockOnMarkers = 7;
    state.barrelNr = 0;
    expect(fireTorpedo(state)).toBe(false);
    expect(state.isTracking).toBe(0);
  });
});

describe('the end of tracking', () => {
  it('comes with the kill, and the other torpedo keeps its course (asm lines 7027-7028)', () => {
    lockOn();
    fireTorpedo(state);
    tick();
    fireTorpedo(state);
    tick();
    const course = velocity(4);
    expect(course[0]).not.toBe(0);
    state.galaxyMap[state.currentSector] = 2;
    processHit(state, 0);
    expect(state.isTracking).toBe(0);
    put(0, -400, 0, 2600);
    tick();
    expect(velocity(4)).toEqual(course);
  });

  it('does not come with hits on a Zylon torpedo or on a basestar that survives (asm lines 7018-7025)', () => {
    state.isTracking = 1;
    state.shapeType[2] = ShapeType.PhotonTorpedo;
    processHit(state, 2);
    expect(state.isTracking).toBe(1);
    put(0, 0, 0, 2600);
    state.shapeType[0] = ShapeType.ZylonBasestar;
    state.hitTorpedoAge = 15;
    processHit(state, 0);
    expect(state.isTracking).toBe(1);
  });

  it('comes with the next shot without lock-on, for both torpedoes', () => {
    lockOn();
    fireTorpedo(state);
    tick();
    state.lockOnMarkers = 0;
    fireTorpedo(state);
    expect(state.isTracking).toBe(0);
    put(0, -450, 400, 2600);
    const course = velocity(3);
    tick();
    expect(velocity(3)).toEqual(course);
    expect(velocity(4)).toEqual([0, 0]);
  });

  it('keeps the target of the shot when M chooses another one (asm line 6519)', () => {
    put(1, -2000, 0, 2600);
    lockOn();
    fireTorpedo(state);
    processCommands(state, [GameCommand.ManualTarget]);
    expect(state.plTracked).toBe(1);
    expect(state.homingTarget).toBe(0);
    expect(flyOn()).toBe(true);
    expect(state.obj.zHi[1]).not.toBe(0);
  });

  it('follows the second ship when that one is tracked', () => {
    state.plTracked = 1;
    state.lockOnMarkers = LOCK_ON.z;
    fireTorpedo(state);
    expect(state.homingTarget).toBe(1);
  });

  it('comes with a hit on a starbase (asm lines 7022-7028)', () => {
    state.isStarbaseSector = true;
    state.isTracking = 1;
    processHit(state, 0);
    expect(state.isTracking).toBe(0);
  });

  it.each([GameCommand.AftView, GameCommand.LongRangeScanView, GameCommand.GalacticChartView,
    GameCommand.FrontView, GameCommand.Computer, GameCommand.Shields, GameCommand.Tracking])(
    'a shot right after command %i flies straight, because lock-on starts anew (asm line 6422)', command => {
      lockOn();
      processCommands(state, [command]);
      fireTorpedo(state);
      expect(state.isTracking).toBe(0);
      tick();
      expect(velocity(3)).toEqual([0, 0]);
    });

  it('never starts in the aft view', () => {
    processCommands(state, [GameCommand.AftView]);
    for (let i = 0; i < 40; i++) { put(0, 0, 0, -2000); tick(); }
    fireTorpedo(state);
    expect(state.isTracking).toBe(0);
  });

  it('looking aft, a torpedo that was steered no longer rises and holds its x-velocity', () => {
    lockOn();
    fireTorpedo(state);
    tick();
    const [across] = velocity(3);
    expect(across).not.toBe(0);
    processCommands(state, [GameCommand.AftView]);
    for (let i = 0; i < 5; i++) tick();
    expect(velocity(3)).toEqual([across, 0]);
  });

  it('works with a damaged computer, but not with a destroyed one', () => {
    state.subsystemDamage[SubSystem.Computer] = 1;
    lockOn();
    state.subsystemDamage[SubSystem.Computer] = 2;
    tick();
    fireTorpedo(state);
    expect(state.isTracking).toBe(0);
  });

  it('comes with a new mission', () => {
    Object.assign(state, { isTracking: 1, homingTarget: 1 });
    state.playerColumn.fill(9);
    state.playerRow.fill(9);
    state.reset();
    expect([state.isTracking, state.homingTarget, ...state.playerColumn, ...state.playerRow]).toEqual(Array(12).fill(0));
  });
});

describe('the second torpedo (asm lines 6495-6540)', () => {
  /** One game loop with the trigger down or up */
  const play = (trigger: boolean, commands: GameCommand[] = []) => {
    controlShip(state, loop, Object.assign(new InputState(), { trigger, commands }));
    if (!state.isGameOver) tick();
  };
  const inFlight = () => state.torpedoLife.filter(life => life > 0).length;
  const launches = () => state.soundQueue.filter(s => s.type === 'noise').length;
  const energy = () => Number(state.energyHi.toString(16)) * 100 + Number(state.energyLo.toString(16));

  beforeEach(() => {
    lockOn([0, 0, 2600]);
    state.soundQueue = [];
    state.energyCount = 0;
  });

  it('leaves the other barrel in the next loop if the trigger is still down, with its own sound and energy', () => {
    const before = energy();
    play(true);
    expect(inFlight()).toBe(1);
    play(true);
    expect(inFlight()).toBe(2);
    expect(state.isTracking).toBe(1);
    for (let i = 0; i < 40; i++) { put(0, 0, 0, 2600); play(true); }
    expect(launches()).toBe(2);
    expect(before - energy()).toBeGreaterThanOrEqual(20);
    expect(before - energy()).toBeLessThan(25);
  });

  it('needs the trigger in the next loop: a tap of a single loop fires once', () => {
    play(true);
    play(false);
    play(false);
    expect(launches()).toBe(1);
  });

  it('does not come without full lock-on', () => {
    state.lockOnMarkers = LOCK_ON.x | LOCK_ON.y;
    play(true);
    play(true);
    play(true);
    expect(launches()).toBe(1);
  });

  it('does not wait for its barrel to reload', () => {
    state.torpedoLife[1] = 250;
    play(true);
    play(true);
    expect(launches()).toBe(2);
    expect(state.torpedoLife[1]).toBe(254);
  });

  it('comes from the same barrel when photons are damaged, and takes back the first torpedo', () => {
    state.subsystemDamage[SubSystem.Photons] = 1;
    play(true);
    play(true);
    expect(launches()).toBe(2);
    expect(state.torpedoLife).toEqual([254, 0]);
  });

  it('does not come from destroyed photons', () => {
    state.subsystemDamage[SubSystem.Photons] = 2;
    play(true);
    play(true);
    expect(launches()).toBe(0);
  });

  it.each([GameCommand.AftView, GameCommand.LongRangeScanView, GameCommand.GalacticChartView, GameCommand.Pause,
    GameCommand.AbortMission, GameCommand.Hyperwarp])('does not come when command %i is given in between', command => {
    play(true);
    play(true, [command]);
    if (command === GameCommand.Pause) play(true, [command]);
    else if (!state.isGameOver) play(true);
    expect(launches()).toBe(1);
  });

  it('does not come after the mission has ended', () => {
    play(true);
    endMission(state, 'complete');
    play(true);
    expect(launches()).toBe(1);
  });
});

describe('guards for earlier rules', () => {
  it.each([[ViewMode.Front, 102], [ViewMode.Aft, -102], [ViewMode.LongRangeScan, 118], [ViewMode.GalacticChart, 102]])(
    'from view %i a torpedo flies at %i (asm lines 6556-6560)', (view, speed) => {
      state.viewMode = view;
      fireTorpedo(state);
      expect(velToSigned(state.obj.zVel[3])).toBe(speed);
    });

  it('a reset clears the last attacker and the blip', () => {
    state.newAttacker = 1;
    state.blipCycle = 2;
    state.reset();
    expect(state.newAttacker).toBe(-1);
    expect(state.blipCycle).toBe(5);
  });

  it('a hit ends the pause of lock-on after a shot (asm line 7016)', () => {
    put(0, -256, -256, 700);
    state.lockOnMarkers = 0;
    fireTorpedo(state);
    expect(state.lockOnLife).toBe(12);
    state.drainAttComp = 0; // So that it does not count down
    expect(flyOn()).toBe(true);
    expect(state.lockOnLife).toBe(0);
  });

  it.each([[ViewMode.Front, 0x0A00, true], [ViewMode.LongRangeScan, 0x0A00, false], [ViewMode.LongRangeScan, -0x0A00, true]])(
    'view %i: a torpedo at the target at z = %i hits: %s. Every view but the front one measures backwards (asm lines 6981-6985)',
    (view, z, isHit) => {
      state.viewMode = view;
      put(0, 0, 0, z);
      put(3, 0, 0, z);
      state.torpedoLife[0] = 200;
      state.shapeType[3] = ShapeType.PhotonTorpedo;
      tick();
      expect(state.killCount).toBe(isHit ? 1 : 0);
    });
});
