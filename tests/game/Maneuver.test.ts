import { beforeEach, describe, expect, it } from 'vitest';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { isEmptyTarget, processHit, removeTarget } from '../../src/game/Combat';
import { controlShip } from '../../src/game/Commands';
import { toggleShields } from '../../src/game/Controls';
import { maneuverZylons } from '../../src/game/Maneuver';
import { InputState } from '../../src/input/InputState';
import { randomByte, seedRandom, velToSigned } from '../../src/math/FixedPoint';
import { coordFromSigned, coordToSigned } from '../../src/math/PositionVector';
import { MissionLevel, ShapeType, ViewMode } from '../../src/types';

/** Rows of velocity indices, as in the ROM */
const Z = 0;
const X = 2;
const Y = 4;

let state: GameState;
let loop: GameLoop;

beforeEach(() => {
  seedRandom(5);
  state = new GameState();
  state.reset();
  state.newVelocity = 0;
  state.galaxyMap.fill(0);
  state.galaxyMap[0] = 1; // The mission goes on
  loop = new GameLoop(state);
});

const sectorHolds = (ships: number) => { state.galaxyMap[state.currentSector] = ships; };
const isThere = (i: number) => !isEmptyTarget(state, i);
const z = (i: number) => coordToSigned(state.getZ(i));

function put(i: number, x: number, y: number, zPos: number, shape = ShapeType.ZylonFighter) {
  state.shapeType[i] = shape;
  state.setX(i, coordFromSigned(x));
  state.setY(i, coordFromSigned(y));
  state.setZ(i, coordFromSigned(zPos));
}

/** The game controls one ship in every 4th game loop, and they take turns (asm lines 5610-5642) */
function turnOf(ship: number) {
  state.count256 = 4;
  state.controlledZylon = ship ^ 1;
  maneuverZylons(state);
  expect(state.controlledZylon).toBe(ship);
}

const milestones = (ship: number) => [Z, X, Y].map(row => state.milestoneIndex[row + ship]);

describe('new Zylon ships (asm lines 5644-5682)', () => {
  it('come one after another, up to two and to the number in the sector', () => {
    sectorHolds(1);
    for (let i = 0; i < 40; i++) loop.tick();
    expect([isThere(0), isThere(1)].filter(Boolean)).toHaveLength(1);
    sectorHolds(3);
    for (let i = 0; i < 8; i++) loop.tick();
    expect([isThere(0), isThere(1)]).toEqual([true, true]);
  });

  it('do not come to an empty sector', () => {
    for (let i = 0; i < 40; i++) loop.tick();
    expect([isThere(0), isThere(1)]).toEqual([false, false]);
  });

  it('start at least $7100 KM ahead, within the limits of the sector', () => {
    sectorHolds(1);
    state.vicinityMask = 0x0F;
    for (let i = 0; i < 100; i++) {
      put(0, 0, 0, 0);
      put(1, 0, 0, 0);
      turnOf(0);
      expect(z(0)).toBeGreaterThanOrEqual(0x7100);
      const [x, y] = [state.getX(0), state.getY(0)].map(c => Math.abs(coordToSigned(c)));
      expect(y).toBeLessThanOrEqual(0x1000);
      expect(x).toBeGreaterThanOrEqual(0x1200);
      expect(x).toBeLessThanOrEqual(0x2300);
    }
  });

  it('start $1300 KM further to the side than up or down (asm line 5676)', () => {
    sectorHolds(1);
    state.vicinityMask = 0x7F;
    for (let i = 0; i < 100; i++) {
      put(0, 0, 0, 0);
      turnOf(0);
      const [x, y] = [state.getX(0), state.getY(0)].map(c => Math.abs(coordToSigned(c)));
      expect(x - y).toBe(0x1300);
    }
  });

  it('take over the low bytes of the empty slot, which turns and moves on (asm lines 3365-3478)', () => {
    const start = (steps: number, turn: number) => {
      put(0, 0x1234, 0x2345, 0x3456);
      [state.obj.xVel[0], state.obj.yVel[0], state.obj.zVel[0]] = [3, 0, 5];
      removeTarget(state, 0);
      state.count256 = 1;
      for (let n = 0; n < steps; n++) { // No new ship yet: the sector is empty
        if (turn !== 0) loop.rotateField(turn, 0);
        loop.tick();
      }
      expect(isThere(0)).toBe(false);
      sectorHolds(1);
      turnOf(0);
      sectorHolds(0);
      return [Math.abs(coordToSigned(state.getX(0))) & 0xFF, state.obj.zLo[0]];
    };
    expect(start(0, 0)).toEqual([0x34, 0x56]);
    expect(start(10, 0)).toEqual([0x34 + 30, 0x56 + 50]);
    // Turning adds 1/64 of the other coordinate in every step: about 209 to x, and -77 to z
    expect(start(2, 1)).not.toEqual([0x34 + 6, 0x56 + 10]);
  });

  it('attack at once in Novice missions, and keep other patterns for later ones', () => {
    sectorHolds(1);
    const patterns = (level: MissionLevel) => {
      state.missionLevel = level;
      return new Set(Array.from({ length: 200 }, () => {
        put(0, 0, 0, 0);
        turnOf(0);
        return state.flightPattern[0];
      }));
    };
    expect(patterns(MissionLevel.Novice)).toEqual(new Set([0]));
    expect(patterns(MissionLevel.Pilot)).toEqual(new Set([0, 1, 4]));
  });

  it('do not come once the mission is over', () => {
    sectorHolds(2);
    state.isGameOver = true;
    for (let i = 0; i < 1000; i++) maneuverZylons(Object.assign(state, { count256: i & 0xFF }));
    expect([isThere(0), isThere(1), isThere(2)]).toEqual([false, false, false]);
  });
});

describe('flight patterns (asm lines 5684-5793)', () => {
  beforeEach(() => sectorHolds(1));

  it('a ship accelerates by one step in each of its turns', () => {
    put(0, 500, -500, 9000);
    state.flightPattern[0] = 0;
    state.velocityIndex.fill(7);
    const speeds = Array.from({ length: 11 }, () => {
      turnOf(0);
      return [state.obj.zVel[0], state.obj.xVel[0], state.obj.yVel[0]].map(v => velToSigned(v) + 0);
    });
    expect(speeds.map(([zVel]) => zVel)).toEqual([0, 0, -1, -2, -4, -8, -16, -30, -62, -62, -62]);
    expect(speeds.map(([, , yVel]) => yVel)).toEqual([0, 1, 2, 4, 8, 16, 30, 62, 62, 62, 62]);
  });

  it.each([
    [0x0A00, false, 15], [0x09FF, false, 0], [-100, false, 0], [-60000, false, 0], [9000, false, 15],
    [-0x0B00, true, 15], [-0x0B01, true, 0], [-100, true, 15], [9000, true, 15], [100, true, 15], [-9000, true, 0],
  ])('at z = %i, attack from behind %s, it heads for z-velocity %i', (zPos, isBack, index) => {
    put(0, 1, -1, zPos);
    state.isBackAttack[0] = isBack ? 1 : 0;
    state.milestoneTimer[0] = 50;
    turnOf(0);
    expect(milestones(0)).toEqual([index, 15, 0]);
  });

  it('a slower pattern picks its directions at random, every 121 turns', () => {
    state.missionLevel = MissionLevel.Pilot;
    put(1, 0, 0, 30000);
    state.flightPattern[1] = 1;
    state.milestoneTimer[1] = 0;
    turnOf(1);
    const first = milestones(1);
    expect(first.every(index => index === 1 || index === 14)).toBe(true);
    state.milestoneIndex.fill(9);
    for (let i = 0; i < 120; i++) turnOf(1);
    expect(milestones(1)).toEqual([9, 9, 9]);
    turnOf(1);
    expect(milestones(1)).not.toContain(9);
  });

  it('becomes the attack pattern for a ship in view, or behind us', () => {
    state.missionLevel = MissionLevel.Pilot;
    const patternAt = (zPos: number, view = ViewMode.Front, x = 0, y = 0) => {
      state.viewMode = view;
      put(0, x, y, zPos);
      state.velocityIndex.fill(7);
      state.count256 = 1;
      loop.tick();
      state.flightPattern[0] = 4;
      state.milestoneTimer[0] = 50;
      turnOf(0);
      return state.flightPattern[0];
    };
    expect(patternAt(0x2100)).toBe(4);
    expect(patternAt(0x1F00)).toBe(0);
    expect(patternAt(0x0C80)).toBe(4); // Its shape is the dot of the Long-Range Scan
    expect(patternAt(0x0800)).toBe(0);
    expect(patternAt(0x0800, ViewMode.Front, 0, 5000)).toBe(4); // Above the view
    expect(patternAt(0x0800, ViewMode.Front, -9000)).toBe(4);
    expect(patternAt(-60000)).toBe(0);
    expect(patternAt(0x0800, ViewMode.LongRangeScan)).toBe(4);
    expect(patternAt(0x0800, ViewMode.GalacticChart)).toBe(4);
    expect(patternAt(0x0800, ViewMode.Aft)).toBe(4);
  });

  it('attacks from behind in about 1 of 5 cases, for Warriors and Commanders only', () => {
    const share = (level: MissionLevel) => {
      state.missionLevel = level;
      let back = 0;
      for (let i = 0; i < 2000; i++) {
        put(0, 0, 9000, 9000);
        state.milestoneTimer[0] = 0;
        turnOf(0);
        back += state.isBackAttack[0];
      }
      return back / 2000;
    };
    expect(share(MissionLevel.Novice)).toBe(0);
    expect(share(MissionLevel.Pilot)).toBe(0);
    for (const level of [MissionLevel.Warrior, MissionLevel.Commander]) {
      expect(share(level)).toBeGreaterThan(0.14);
      expect(share(level)).toBeLessThan(0.24);
    }
  });

  it('goes on while the player looks at the chart, but not during a warp or at a starbase', () => {
    for (const [change, moves] of [
      [{ viewMode: ViewMode.GalacticChart }, true], [{ warpState: 0x7F as const }, false], [{ isStarbaseSector: true }, false],
    ] as const) {
      Object.assign(state, { viewMode: ViewMode.Front, warpState: 0, isStarbaseSector: false }, change);
      put(0, 0, 9000, 9000);
      state.velocityIndex.fill(7);
      state.count256 = 4;
      state.controlledZylon = 1;
      maneuverZylons(state);
      expect(state.velocityIndex[Z]).toBe(moves ? 8 : 7);
    }
  });

  it('a ship that flies through z = 0 is still there', () => {
    put(0, 5000, 5000, 62);
    state.obj.zVel[0] = 0x80 | 62;
    state.count256 = 1;
    loop.tick();
    expect(isThere(0)).toBe(true);
    expect(Math.abs(z(0))).toBeLessThanOrEqual(1);
    state.count256 = 1;
    loop.tick();
    expect(z(0)).toBeLessThan(-50);
  });
});

describe('ships follow our rotation (asm lines 5555-5588)', () => {
  const push = (joystickX: number, joystickY: number, loops: number) => {
    for (let i = 0; i < loops; i++) {
      controlShip(state, loop, Object.assign(new InputState(), { joystickX, joystickY }));
      state.count256 = 1;
      maneuverZylons(state);
    }
  };

  beforeEach(() => {
    state.velocityIndex.fill(7);
    state.followTimer.fill(0);
  });

  it.each([[ViewMode.Front, 1], [ViewMode.Aft, -1]])('in view %i a step of the stick changes the index by %i times it', (view, sign) => {
    state.viewMode = view;
    push(1, -1, 1);
    expect(Array.from(state.velocityIndex)).toEqual([7, 7, 7 + sign, 7 + sign, 7 - sign, 7 - sign]);
  });

  it('faster ships react sooner, and none beyond the ends of the table', () => {
    push(1, 0, 1); // Index 8 waits for 14 loops, then 9 for 12
    push(1, 0, 14);
    expect(state.velocityIndex[X]).toBe(8);
    push(1, 0, 1);
    expect(state.velocityIndex[X]).toBe(9);
    push(1, 0, 13);
    expect(state.velocityIndex[X]).toBe(10);
    push(1, 0, 200);
    expect(state.velocityIndex[X]).toBe(15);
    push(-1, 0, 300);
    expect(state.velocityIndex[X]).toBe(0);
  });

  it('nothing happens while the stick is at rest', () => {
    push(1, 1, 1);
    const before = Array.from(state.velocityIndex);
    push(0, 0, 100);
    expect(Array.from(state.velocityIndex)).toEqual(before);
  });
});

describe('firing (asm lines 5795-5849)', () => {
  beforeEach(() => {
    sectorHolds(1);
    state.shapeType[2] = ShapeType.PhotonTorpedo;
    state.zylonTorpedoLife = 0;
    state.torpedoDelay = 0;
  });

  const fires = (x: number, y: number, zPos: number, ship = 0) => {
    state.zylonTorpedoLife = 0;
    put(ship, x, y, zPos);
    turnOf(ship);
    return state.zylonTorpedoLife === 62;
  };

  it('needs a ship nearer than $2000 KM and within 768 KM of our level', () => {
    expect(fires(0, 0, 0x1FFF)).toBe(true);
    expect(fires(0, 0, 0x2000)).toBe(false);
    expect(fires(30000, 0x2FF, 3000)).toBe(true);
    expect(fires(0, 0x300, 3000)).toBe(false);
    expect(fires(0, -0x200, 3000)).toBe(true);
    expect(fires(0, -0x201, 3000)).toBe(false);
  });

  it('from behind only above Novice', () => {
    expect(fires(0, 0, -3000)).toBe(false);
    state.missionLevel = MissionLevel.Pilot;
    expect(fires(0, 0, -3000)).toBe(true);
    expect(velToSigned(state.obj.zVel[2])).toBe(80);
    expect(fires(0, 0, -0x2000)).toBe(true);
    expect(fires(0, 0, -0x2001)).toBe(false);
  });

  it('starts at the ship, flies at 80 KM a loop and makes that ship the attacker', () => {
    expect(fires(-700, 100, 3000, 1)).toBe(true);
    expect([state.getX(2), state.getY(2), state.getZ(2)].map(coordToSigned)).toEqual([-700, 100, 3000]);
    expect(velToSigned(state.obj.zVel[2])).toBe(-80);
    expect(state.newAttacker).toBe(1);
    expect(state.shapeType[2]).toBe(ShapeType.PhotonTorpedo);
  });

  it('follows soon after the last torpedo ended, never while it flies', () => {
    let last = -1;
    const pauses: number[] = [];
    let life = 0;
    for (let i = 0; i < 1000; i++) {
      put(0, 700, 0, 7900); // In view, and it misses
      loop.tick();
      if (state.zylonTorpedoLife > life && state.shapeType[2] === ShapeType.PhotonTorpedo) {
        if (last >= 0 && life === 0) pauses.push(i - last);
        last = i;
      }
      life = state.shapeType[2] === ShapeType.PhotonTorpedo ? state.zylonTorpedoLife : 0;
    }
    expect(pauses.length).toBeGreaterThan(5);
    expect(Math.min(...pauses)).toBeGreaterThanOrEqual(62);
    expect(Math.max(...pauses)).toBeLessThanOrEqual(72);
  });

  it('waits for two more turns after a hit on our ship (asm lines 3962-3963)', () => {
    toggleShields(state);
    put(2, 0, 0, 100, ShapeType.PhotonTorpedo);
    state.zylonTorpedoLife = 40;
    state.count256 = 1;
    loop.tick();
    expect(state.torpedoDelay).toBe(2);
    expect([fires(0, 0, 3000), fires(0, 0, 3000), fires(0, 0, 3000)]).toEqual([false, false, true]);
  });

  it('is over with the mission', () => {
    state.isGameOver = true;
    expect(fires(0, 0, 3000)).toBe(false);
  });
});

describe('meteors (asm lines 5609-5637)', () => {
  const waitForMeteor = (limit = 2000) => {
    for (let i = 0; i < limit; i++) {
      loop.tick();
      if (state.shapeType[2] === ShapeType.Meteor && isThere(2)) return i;
    }
    return -1;
  };

  it('come to an empty sector, slowly toward us', () => {
    expect(waitForMeteor()).toBeGreaterThanOrEqual(0);
    expect(z(2)).toBeGreaterThan(0x0E00);
    expect(z(2)).toBeLessThan(0x1000);
    expect([state.obj.xVel[2], state.obj.yVel[2], velToSigned(state.obj.zVel[2])]).toEqual([0, 0, -8]);
    expect(state.pixelColumn[2]).toBe(-1); // Not where the last object of this slot was
  });

  it('start in many places', () => {
    const places = new Set<string>();
    const lowBytes = new Set<number>();
    for (let i = 0; i < 40; i++) {
      waitForMeteor();
      places.add([state.obj.xHi[2], state.obj.yHi[2]].join());
      lowBytes.add(state.obj.xLo[2]);
      state.setZ(2, coordFromSigned(0));
      state.zylonTorpedoLife = 0;
      state.shapeType[2] = ShapeType.PhotonTorpedo;
    }
    expect(places.size).toBeGreaterThan(25);
    expect(lowBytes.size).toBeGreaterThan(25);
  });

  it('are on a collision course in 1 of 256 cases, not more', () => {
    // Low bytes of 0 would let -256 count as a hit too, and make it 1 of 114
    let meteors = 0;
    let close = 0;
    state.count256 = 1;
    for (let seed = 1; meteors < 6000; seed++) {
      seedRandom(seed);
      const lows = [seed & 0xFF, seed * 7 & 0xFF]; // As the empty slot moves on
      if (randomByte() >= 4) continue; // No meteor now, nor in the game: skip the wait
      seedRandom(seed);
      state.shapeType[2] = ShapeType.PhotonTorpedo;
      removeTarget(state, 2);
      [state.obj.xLo[2], state.obj.yLo[2]] = lows;
      maneuverZylons(state);
      expect(state.shapeType[2]).toBe(ShapeType.Meteor);
      meteors++;
      if ([state.obj.xHi[2], state.obj.yHi[2]].every(hi => hi === 0 || hi === 0xFF)) close++;
    }
    expect(close).toBeGreaterThan(10);
    expect(close).toBeLessThan(38);
  });

  it('start as far behind us as to the side in the aft view (asm lines 9595-9625)', () => {
    state.viewMode = ViewMode.Aft;
    for (let i = 0; i < 40; i++) {
      state.shapeType[2] = ShapeType.PhotonTorpedo;
      removeTarget(state, 2);
      state.count256 = 4;
      while (state.shapeType[2] !== ShapeType.Meteor) maneuverZylons(state);
      const [x, y] = [state.getX(2), state.getY(2)].map(c => Math.abs(coordToSigned(c)));
      // The high bytes are 0-15, the low bytes 0, and z has a low byte of $80
      expect([x & 0xFF, y & 0xFF]).toEqual([0, 0]);
      const far = Math.max(x, y);
      if (far > 0) expect(z(2)).toBe(-far + 0x80);
    }
  });

  it('start anywhere on the Long-Range Scan, ahead for odd distances and behind us for even ones', () => {
    state.viewMode = ViewMode.LongRangeScan;
    const signs = new Set<string>();
    for (let i = 0; i < 60; i++) {
      state.shapeType[2] = ShapeType.PhotonTorpedo;
      removeTarget(state, 2);
      state.count256 = 4;
      while (state.shapeType[2] !== ShapeType.Meteor) maneuverZylons(state);
      expect(state.obj.zSign[2]).toBe(state.obj.zHi[2] & 1);
      signs.add(`${state.obj.zSign[2]} ${state.obj.zHi[2] >> 7}`);
    }
    expect(signs.size).toBe(4);
  });

  it('stay as long as they can be seen, unless a Zylon ship shoots', () => {
    waitForMeteor();
    put(2, 0, 0, 0x0F00, ShapeType.Meteor);
    for (let i = 0; i < 200; i++) loop.tick();
    expect(z(2)).toBe(0x0F00 - 200 * 8);
    expect(state.zylonTorpedoLife).toBe(60);
    // Without the wait after a hit (asm lines 5800-5801)
    state.torpedoDelay = 2;
    sectorHolds(1);
    put(0, 0, 0, 3000);
    turnOf(0);
    expect(state.shapeType[2]).toBe(ShapeType.PhotonTorpedo);
    expect(state.zylonTorpedoLife).toBe(62);
  });

  it('can take the place of a Zylon torpedo out of sight, but not of one in view', () => {
    const isReplaced = (zPos: number) => {
      for (let i = 0; i < 3000; i++) {
        put(2, 0, 0, zPos, ShapeType.PhotonTorpedo);
        state.obj.zVel[2] = 0;
        state.zylonTorpedoLife = 50;
        loop.tick();
        if (state.shapeType[2] === ShapeType.Meteor) return true;
      }
      return false;
    };
    expect(isReplaced(3000)).toBe(false);
    expect(isReplaced(-3000)).toBe(true);
  });

  it('hit our ship like a torpedo, and do not count when shot', () => {
    toggleShields(state);
    put(2, 0, 0, 100, ShapeType.Meteor);
    state.zylonTorpedoLife = 60;
    state.count256 = 1;
    loop.tick();
    expect(state.explLife).toBeGreaterThan(0);
    expect(state.isGameOver).toBe(false);
    put(2, 0, 0, 3000, ShapeType.Meteor);
    processHit(state, 2);
    expect([state.killCount, state.score, isThere(2)]).toEqual([0, 0, false]);
  });
});

describe('a new mission', () => {
  it('clears everything the ships remember', () => {
    Object.assign(state, { controlledZylon: 1, torpedoDelay: 2, joystickX: 1, joystickY: -1 });
    const lists = [state.velocityIndex, state.milestoneIndex, state.milestoneTimer, state.flightPattern, state.isBackAttack, state.followTimer];
    for (const list of lists) list.fill(3);
    state.reset();
    expect([state.controlledZylon, state.torpedoDelay, state.joystickX, state.joystickY]).toEqual([0, 0, 0, 0]);
    for (const list of [state.velocityIndex, state.milestoneIndex, state.milestoneTimer, state.flightPattern, state.isBackAttack, state.followTimer]) {
      expect(Array.from(list).every(v => v === 0)).toBe(true);
    }
    expect(state.vicinityMask).toBe(0);
  });
});
