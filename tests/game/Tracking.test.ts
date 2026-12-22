import { beforeEach, describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';
import { removeTarget, SECOND_SHOT } from '../../src/game/Combat';
import { controlShip, processCommands } from '../../src/game/Commands';
import { spawnStarbase } from '../../src/game/Docking';
import { abortHyperwarp, engageHyperwarp } from '../../src/game/Hyperwarp';
import { updateTracking } from '../../src/game/Tracking';
import { TITLE_PHRASES } from '../../src/data/PhraseTable';
import { InputState } from '../../src/input/InputState';
import { helpGroups } from '../../src/input/KeyBindings';
import { coordFromSigned } from '../../src/math/PositionVector';
import { seedRandom } from '../../src/math/FixedPoint';
import { GameCommand, ShapeType, SubSystem, ViewMode } from '../../src/types';

let state: GameState;
let loop: GameLoop;

beforeEach(() => {
  seedRandom(3);
  state = new GameState();
  state.reset();
  state.newVelocity = 0;
  state.galaxyMap.fill(0);
  state.galaxyMap[0] = 1; // The mission goes on
  loop = new GameLoop(state);
});

function placeZylon(i: number, z = 4000): void {
  state.shapeType[i] = ShapeType.ZylonFighter;
  state.setX(i, coordFromSigned(100));
  state.setY(i, coordFromSigned(100));
  state.setZ(i, coordFromSigned(z));
}

const press = (...commands: GameCommand[]) => processCommands(state, commands);

describe('tracked target (asm lines 3855-3885)', () => {
  beforeEach(() => { state.drainAttComp = 2; });

  it('keeps a live Zylon ship, whichever it is', () => {
    placeZylon(0);
    placeZylon(1);
    updateTracking(state);
    expect(state.plTracked).toBe(0);
    state.plTracked = 1;
    updateTracking(state);
    expect(state.plTracked).toBe(1);
  });

  it('moves on to the other ship when the tracked one is gone, and stays when both are', () => {
    placeZylon(0);
    placeZylon(1);
    updateTracking(state);
    removeTarget(state, 0);
    updateTracking(state);
    expect(state.plTracked).toBe(1);
    removeTarget(state, 1);
    updateTracking(state);
    expect(state.plTracked).toBe(1);
    placeZylon(0); // A replacement
    updateTracking(state);
    expect(state.plTracked).toBe(0);
  });

  it('keeps a target that passes behind us, in every view', () => {
    placeZylon(1, -4000);
    for (const view of [ViewMode.Front, ViewMode.Aft, ViewMode.LongRangeScan, ViewMode.GalacticChart]) {
      state.viewMode = view;
      state.plTracked = 0;
      updateTracking(state);
      expect(state.plTracked).toBe(1);
    }
  });

  it('turns once to the ship that fires, so that M can still leave it', () => {
    placeZylon(0);
    placeZylon(1);
    state.newAttacker = 1;
    updateTracking(state);
    expect(state.plTracked).toBe(1);
    press(GameCommand.ManualTarget);
    updateTracking(state);
    expect(state.plTracked).toBe(0);
  });

  it('chooses nothing by itself while the computer is off or destroyed', () => {
    placeZylon(1);
    state.drainAttComp = 0;
    updateTracking(state);
    expect(state.plTracked).toBe(0);
    state.drainAttComp = 2;
    state.subsystemDamage[SubSystem.Computer] = 2;
    updateTracking(state);
    expect(state.plTracked).toBe(0);
    state.subsystemDamage[SubSystem.Computer] = 1;
    updateTracking(state);
    expect(state.plTracked).toBe(1);
  });
});

describe('M (asm lines 7319-7328)', () => {
  it('switches between the two Zylon ships, also with the computer off', () => {
    placeZylon(0);
    placeZylon(1);
    for (const expected of [1, 0, 1]) {
      press(GameCommand.ManualTarget);
      updateTracking(state);
      expect(state.plTracked).toBe(expected);
    }
  });

  it('is part of the help during a mission', () => {
    const lines = helpGroups('mission', false).flatMap(g => g.lines);
    expect(lines).toContainEqual({ keyLabel: 'M', action: 'TARGET', longAction: 'NEXT TARGET' });
  });
});

describe('other tracked objects', () => {
  it('is the starbase in its sector, and a ship again elsewhere (asm line 6168)', () => {
    state.galaxyMap[state.currentSector] = 5;
    spawnStarbase(state);
    loop.tick();
    expect(state.plTracked).toBe(2);
    press(GameCommand.ManualTarget);
    loop.tick();
    expect(state.plTracked).toBe(2);
  });

  it('is the target marker while we accelerate, then nothing special (asm lines 4750, 4976)', () => {
    engageHyperwarp(state);
    loop.tick();
    expect(state.plTracked).toBe(3);
    for (let i = 0; i < 400 && state.warpState === 0x7F; i++) loop.tick();
    loop.tick();
    expect(state.warpState).toBe(0xFF);
    expect(state.plTracked).toBe(0);
    for (let i = 0; i < 400 && state.warpState !== 0; i++) loop.tick();
    expect(state.plTracked).toBe(0);
  });

  it('leaves the marker when the warp is aborted', () => {
    engageHyperwarp(state);
    loop.tick();
    abortHyperwarp(state);
    loop.tick();
    expect(state.plTracked).toBe(0);
  });
});

describe('firing Zylon ships (asm lines 5640, 5847-5848)', () => {
  /** PLAYERs that launched a torpedo during two rounds of the counter */
  function attackers(): Set<number> {
    const seen = new Set<number>();
    for (let f = 0; f < 512; f++) {
      const before = state.zylonTorpedoLife;
      state.newAttacker = -1;
      loop.tick();
      if (state.zylonTorpedoLife > before && state.shapeType[2] === ShapeType.PhotonTorpedo) seen.add(state.newAttacker);
      state.zylonTorpedoLife = 0; // Never hits us
    }
    return seen;
  }

  it('lets both fire, and a lone ship 1 too', () => {
    state.galaxyMap[state.currentSector] = 2;
    placeZylon(0);
    placeZylon(1, 6000);
    expect(attackers()).toEqual(new Set([0, 1]));
    state.galaxyMap[state.currentSector] = 1;
    removeTarget(state, 0);
    expect(attackers()).toEqual(new Set([1]));
  });

  it('launches from the ship that fires', () => {
    state.galaxyMap[state.currentSector] = 1;
    placeZylon(1, 6000);
    for (let f = 0; f < 256 && state.zylonTorpedoLife === 0; f++) loop.tick();
    expect(state.getZ(2)).toEqual(state.getZ(1));
    expect(state.getX(2)).toEqual(state.getX(1));
  });
});

describe('the view follows the target (asm lines 3887-3900)', () => {
  const input = new InputState();

  /** One frame of the game, with the keys pressed in it */
  function frame(...commands: GameCommand[]): void {
    input.resetFrame();
    input.commands.push(...commands);
    controlShip(state, loop, input);
    if (!state.isGameOver) loop.tick();
  }

  beforeEach(() => {
    state.drainAttComp = 2;
    state.isTrackCompOn = true;
    state.zylonTorpedoLife = 255; // No meteors, and no shots at us
    state.shapeType[2] = ShapeType.PhotonTorpedo;
    state.setX(2, coordFromSigned(-15000));
    state.setZ(2, coordFromSigned(7900));
  });

  it('starts switched off', () => {
    state.reset();
    expect(state.isTrackCompOn).toBe(false);
  });

  it('turns to a ship behind us, and back to one ahead', () => {
    placeZylon(0, -4000);
    frame();
    frame();
    expect(state.viewMode).toBe(ViewMode.Aft);
    placeZylon(0, 4000);
    frame();
    frame();
    expect(state.viewMode).toBe(ViewMode.Front);
  });

  it('stays in the view that shows the target, with its stars', () => {
    placeZylon(0);
    frame();
    const stars = () => Array.from(state.obj.xHi.slice(5, 17));
    const before = stars();
    for (let i = 0; i < 20; i++) frame();
    expect(state.viewMode).toBe(ViewMode.Front);
    expect(stars()).toEqual(before);
  });

  it('switches in the game step after the ship has passed us', () => {
    placeZylon(0, 40);
    state.obj.zVel[0] = 0x80 | 30;
    state.count256 = 1; // Not its turn yet
    frame();
    expect(state.obj.zSign[0]).toBe(1);
    frame();
    expect([state.obj.zSign[0], state.viewMode]).toEqual([0, ViewMode.Front]);
    frame();
    expect(state.viewMode).toBe(ViewMode.Aft);
  });

  it.each<[string, () => void]>([
    ['the tracking computer is off', () => { state.isTrackCompOn = false; }],
    ['the attack computer is off', () => { state.drainAttComp = 0; }],
    ['the computer is destroyed', () => { state.subsystemDamage[SubSystem.Computer] = 2; }],
    ['there is no target', () => removeTarget(state, 0)],
    ['the game is paused', () => { state.isPaused = true; }],
  ])('does not switch while %s', (_, arrange) => {
    placeZylon(0, -4000);
    arrange();
    for (let i = 0; i < 5; i++) frame();
    expect(state.viewMode).toBe(ViewMode.Front);
  });

  it('still switches with a damaged computer', () => {
    placeZylon(0, -4000);
    state.subsystemDamage[SubSystem.Computer] = 1;
    frame();
    frame();
    expect(state.viewMode).toBe(ViewMode.Aft);
  });

  it('leaves the scan and the chart open, wherever the target is', () => {
    for (const command of [GameCommand.LongRangeScanView, GameCommand.GalacticChartView]) {
      for (const z of [4000, -4000]) {
        placeZylon(0, z);
        frame(command);
        const { viewMode } = state;
        for (let i = 0; i < 5; i++) frame();
        expect(viewMode).toBeGreaterThan(ViewMode.Aft);
        expect(state.viewMode).toBe(viewMode);
      }
    }
  });

  it('takes back a view chosen by hand that does not show the target', () => {
    placeZylon(0);
    frame();
    frame(GameCommand.AftView);
    expect(state.viewMode).toBe(ViewMode.Aft);
    frame();
    expect(state.viewMode).toBe(ViewMode.Front);
    frame();
    expect(TITLE_PHRASES[state.titlePhrase]).toBe('FRONT VIEW');
  });

  it('lets a key of the player go first (one KEYCODE for both)', () => {
    placeZylon(0, -4000);
    frame(GameCommand.Shields);
    expect(state.viewMode).toBe(ViewMode.Front);
    frame();
    expect(state.viewMode).toBe(ViewMode.Aft);
  });

  it('goes with M, with the ship that fires and with the one that is left', () => {
    placeZylon(0);
    placeZylon(1, -4000);
    frame();
    frame();
    expect(state.viewMode).toBe(ViewMode.Front);
    frame(GameCommand.ManualTarget);
    frame();
    expect(state.viewMode).toBe(ViewMode.Aft);
    state.newAttacker = 0;
    frame();
    frame();
    expect(state.viewMode).toBe(ViewMode.Front);
    removeTarget(state, 0);
    state.galaxyMap[state.currentSector] = 1; // No replacement
    frame();
    frame();
    expect(state.viewMode).toBe(ViewMode.Aft);
  });

  it('follows a starbase', () => {
    state.galaxyMap[state.currentSector] = 5;
    spawnStarbase(state);
    state.setZ(2, coordFromSigned(-3000));
    frame();
    frame();
    expect(state.viewMode).toBe(ViewMode.Aft);
    state.setZ(2, coordFromSigned(3000));
    frame();
    frame();
    expect(state.viewMode).toBe(ViewMode.Front);
  });

  it('opens the front view for a warp, whatever flies behind us', () => {
    placeZylon(0, -4000);
    frame();
    frame();
    expect(state.viewMode).toBe(ViewMode.Aft);
    frame(GameCommand.Hyperwarp);
    frame();
    expect(state.viewMode).toBe(ViewMode.Front);
    for (let i = 0; i < 100; i++) frame();
    expect([state.warpState, state.viewMode]).toEqual([0x7F, ViewMode.Front]);
  });

  it('looks back at a starbase that we leave, and arrives like that (asm lines 6168, 6179-6189)', () => {
    state.galaxyMap[state.currentSector] = 5;
    spawnStarbase(state);
    state.warpArrivalColumn = (state.warpDepartureColumn + 16) & 0x7F;
    frame(GameCommand.Hyperwarp);
    const seen = new Set<string>();
    for (let i = 0; i < 900 && state.warpState !== 0; i++) {
      frame();
      seen.add(`${state.warpState} ${state.viewMode}`);
    }
    expect([...seen]).toEqual([`${0x7F} ${ViewMode.Front}`, `${0xFF} ${ViewMode.Front}`, `${0xFF} ${ViewMode.Aft}`, `0 ${ViewMode.Aft}`]);
    for (let i = 0; i < 20; i++) frame();
    expect(state.viewMode).toBe(ViewMode.Aft);
  });

  it('leaves the game exactly as the A key does', () => {
    const play = (byComputer: boolean) => {
      seedRandom(5);
      state = new GameState();
      state.reset();
      loop = new GameLoop(state);
      Object.assign(state, { drainAttComp: 2, isTrackCompOn: byComputer, torpedoLife: [200, 180] });
      placeZylon(0, -4000);
      frame(...(byComputer ? [] : [GameCommand.AftView]));
      for (let i = 0; i < 10; i++) frame();
      return { ...state, isTrackCompOn: true };
    };
    const byComputer = play(true);
    expect(byComputer.viewMode).toBe(ViewMode.Aft);
    expect(byComputer).toEqual(play(false));
  });

  it('does all that a view key does: new stars, no lock-on, no second torpedo', () => {
    placeZylon(0, -4000);
    const before = Array.from(state.obj.xHi.slice(5, 17));
    state.lockOnMarkers = 7;
    state.oldTrig0 = SECOND_SHOT;
    input.resetFrame();
    input.trigger = true; // Still held after a shot at full lock-on
    controlShip(state, loop, input);
    input.trigger = false;
    expect(state.viewMode).toBe(ViewMode.Aft);
    expect(state.lockOnMarkers).toBe(0);
    expect(Array.from(state.obj.xHi.slice(5, 17))).not.toEqual(before);
    expect(state.torpedoLife).toEqual([0, 0]);
    expect(state.soundQueue).toEqual([]);
  });

  describe('message', () => {
    const switchWith = (arrange: () => void) => {
      placeZylon(0, -4000);
      state.isTrackCompOn = false;
      frame();
      state.isTrackCompOn = true;
      arrange();
      frame();
      expect(state.viewMode).toBe(ViewMode.Aft);
      return TITLE_PHRASES[state.titlePhrase];
    };

    it('names the new view', () => {
      expect(switchWith(() => {})).toBe('AFT VIEW');
    });

    it('replaces the name of the old view, and a damage report that comes back by itself', () => {
      expect(switchWith(() => { state.titlePhrase = 0xF0; state.titleLifetime = 30; })).toBe('AFT VIEW');
      expect(switchWith(() => {
        state.viewMode = ViewMode.Front;
        state.titlePhrase = state.queuedTitlePhrase = 0x55;
        state.titleLifetime = 30;
      })).toBe('AFT VIEW');
    });

    it('never replaces what the game has to say', () => {
      expect(switchWith(() => { state.titlePhrase = 0x75; state.titleLifetime = 30; })).toBe('RED ALERT');
    });

    it('never replaces a message that is about to appear', () => {
      expect(switchWith(() => { state.newTitlePhrase = 0x75; })).toBe('RED ALERT');
    });
  });
});
