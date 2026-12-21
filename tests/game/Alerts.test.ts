import { beforeEach, describe, it, expect } from 'vitest';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { PF_Y_OFFSET } from '../../src/constants';
import { CompositeRenderer } from '../../src/display/CompositeRenderer';
import { DisplayOptions } from '../../src/display/DisplayOptions';
import { FlashLimiter, signalColors } from '../../src/display/Signals';
import { titleText } from '../../src/display/TitleLineRenderer';
import { processPlayerHit } from '../../src/game/Combat';
import { toggleShields } from '../../src/game/Controls';
import { spawnStarbase } from '../../src/game/Docking';
import { countZylons, updateGalaxyMovement } from '../../src/game/GalaxyMap';
import { engageHyperwarp } from '../../src/game/Hyperwarp';
import { endMission } from '../../src/game/Mission';
import { coordFromSigned } from '../../src/math/PositionVector';
import { fakeScreen } from '../helpers/RecordingCanvas';
import { HitBadness, SubSystem, ViewMode } from '../../src/types';

let state: GameState;
let loop: GameLoop;

beforeEach(() => {
  state = new GameState();
  state.reset();
  loop = new GameLoop(state);
});

/** Warp one sector to the right, which holds this, and stop at the frame of arrival */
function arriveAt(sectorContent: number) {
  state.warpArrivalColumn = 0x4B;
  engageHyperwarp(state);
  state.galaxyMap[0x49] = sectorContent;
  let f = 0;
  do loop.tick(); while (state.warpState !== 0 && ++f < 900);
  expect(state.currentSector).toBe(0x49);
}

describe('red alert (asm lines 4875-4885)', () => {
  it('is announced in a Zylon sector, for 254 game loops', () => {
    arriveAt(2);
    expect(titleText(state)).toBe('RED ALERT');
    for (let i = 0; i < 252; i++) loop.tick();
    expect(titleText(state)).toBe('RED ALERT');
    for (let i = 0; i < 2; i++) loop.tick();
    expect(titleText(state)).toBe('');
  });

  it('is not announced in an empty sector or at a starbase', () => {
    for (const content of [0, 5]) {
      state.reset();
      arriveAt(content);
      expect(titleText(state)).toBe('HYPERWARP COMPLETE');
      expect(state.redAlertLife).toBe(0);
    }
  });

  it('flashes the background every 64 game loops and then stops (asm lines 3773-3789)', () => {
    arriveAt(2);
    const isRed: boolean[] = [];
    for (let i = 0; i < 300; i++) {
      isRed.push(signalColors(state).background === 0x42);
      loop.tick();
    }
    expect(isRed.slice(0, 32).every(Boolean)).toBe(true);
    expect(isRed.slice(32, 64).some(Boolean)).toBe(false);
    expect(isRed.slice(64, 96).every(Boolean)).toBe(true);
    expect(isRed.slice(255).some(Boolean)).toBe(false);
  });

  it('ends with the mission', () => {
    arriveAt(2);
    state.shieldsColor = 0;
    processPlayerHit(state);
    expect(state.redAlertLife).toBe(0);
    expect(titleText(state)).toBe('');
  });
});

describe('messages from a starbase (asm lines 8901-9010)', () => {
  const BASE = 0x35;

  /** Put Zylons in these sectors around the only starbase, which they hunt */
  function chart(...zylons: number[]) {
    state.galaxyMap.fill(0);
    state.galaxyMap[BASE] = 5;
    for (const sector of zylons) state.galaxyMap[sector] = 1;
    state.huntSector = BASE;
    state.huntTimer = 7;
  }

  /** Let the Zylon units move once */
  function moveZylons() {
    state.zylonUnitTimer = 0;
    state.clockTimer = 0;
    updateGalaxyMovement(state);
  }

  const NORTH = BASE - 16, WEST = BASE - 1, SOUTH = BASE + 16, EAST = BASE + 1;

  it('warns first: STARBASE SURROUNDED, with twice the time', () => {
    chart(NORTH - 16, WEST, SOUTH, EAST); // The first one moves in from above
    moveZylons();
    expect(state.galaxyMap[NORTH]).not.toBe(0);
    expect(state.newTitlePhrase).toBe(0x13);
    expect(state.zylonUnitTimer).toBe(99);
    expect(state.galaxyMap[BASE]).toBe(5);
  });

  it('then reports the loss: STARBASE DESTROYED, 2 Zylons and 18 points less', () => {
    chart(NORTH, WEST, SOUTH, EAST);
    const score = state.score;
    moveZylons();
    expect(state.newTitlePhrase).toBe(0x15);
    expect(state.galaxyMap[BASE]).toBe(2);
    expect(state.score).toBe(score - 1 - 18);
    expect(state.zylonUnitTimer).toBe(49);
  });

  it('needs Zylons to the north, west, south and east only (asm lines 9713-9720)', () => {
    for (const free of [NORTH, WEST, SOUTH, EAST]) {
      chart(...[NORTH, WEST, SOUTH, EAST].filter(s => s !== free));
      state.currentSector = free; // Nobody moves there
      moveZylons();
      expect(state.galaxyMap[BASE], `without ${free}`).toBe(5);
    }
  });

  it('counts another starbase as an occupied sector', () => {
    chart(NORTH, WEST, SOUTH);
    state.galaxyMap[EAST] = 5;
    moveZylons();
    expect(state.starbasesDestroyed).toBe(1);
  });

  it('goes on after a siege that our ship has broken', () => {
    chart(NORTH - 16, WEST, SOUTH, EAST);
    moveZylons();
    expect(state.newTitlePhrase).toBe(0x13);
    state.galaxyMap[NORTH] = 0; // Destroyed by our ship, which stays there
    state.currentSector = NORTH;
    for (let turn = 0; turn < 20; turn++) moveZylons();
    expect(state.galaxyMap[BASE]).toBe(5);
    expect(state.galaxyMap[NORTH]).toBe(0);
    expect(countZylons(state)).toBe(3);
  });

  it('lets the Zylons hunt the next starbase in the turn in which one is lost', () => {
    chart(NORTH, WEST, SOUTH, EAST);
    state.galaxyMap[0x5C] = 5;
    moveZylons();
    expect(state.starbasesDestroyed).toBe(1);
    expect([state.huntSector, state.huntTimer]).toEqual([0x5C, 7]);
    expect(countZylons(state)).toBe(4 + 2);
  });

  it('is silent, and gives no extra time, with a destroyed subspace radio', () => {
    state.subsystemDamage[SubSystem.SubSpaceRadio] = 2;
    chart(NORTH - 16, WEST, SOUTH, EAST);
    moveZylons();
    expect([state.newTitlePhrase, state.zylonUnitTimer]).toEqual([0xFF, 49]);
    moveZylons();
    expect(state.galaxyMap[BASE]).toBe(2);
    expect(state.newTitlePhrase).toBe(0xFF);
  });

  it('does not treat the next chart row as a neighbour of a sector on the edge', () => {
    state.galaxyMap.fill(1);
    state.galaxyMap[0x30] = 5;
    state.huntSector = 0x30;
    moveZylons();
    expect(state.galaxyMap[0x30]).toBe(5);
  });
});

describe('background of the space view', () => {
  const background = () => signalColors(state).background;

  it('is tinted while shields are up, in front and aft view (asm line 3774)', () => {
    expect(background()).toBe(0);
    toggleShields(state);
    for (const view of [ViewMode.Front, ViewMode.Aft]) {
      state.viewMode = view;
      expect(background()).toBe(0xA0);
    }
    toggleShields(state);
    expect(background()).toBe(0);
  });

  it('is always the same in the long range scan (asm lines 4059-4063)', () => {
    state.viewMode = ViewMode.LongRangeScan;
    expect(background()).toBe(0xA0);
    state.redAlertLife = 255;
    state.hitBadness = HitBadness.ShieldsHit;
    expect(background()).toBe(0xA0);
  });

  it('flashes once when a hit is absorbed, for 17 game loops (asm lines 4051-4058, 8852-8856)', () => {
    toggleShields(state);
    state.galaxyMap[state.currentSector] = 0;
    state.setX(2, coordFromSigned(0));
    state.setY(2, coordFromSigned(0));
    state.setZ(2, coordFromSigned(10));
    state.zylonTorpedoLife = 20;
    loop.tick();
    expect(state.hitBadness).toBe(HitBadness.ShieldsHit);
    let frames = 0;
    for (; state.hitBadness !== HitBadness.NoHit; frames++) {
      expect(background()).not.toBe(0xA0);
      loop.tick();
    }
    expect(frames).toBeLessThanOrEqual(17);
    expect(frames).toBeGreaterThanOrEqual(15);
    expect(background()).toBe(0xA0);
  });

  it('never flashes more than three times a second, whatever happens at once', () => {
    const limiter = new FlashLimiter();
    toggleShields(state);
    const shown: number[] = [];
    for (let f = 0; f < 3000; f++) {
      if (f % 300 === 0) state.redAlertLife = 255;
      state.hitBadness = f % 40 < 17 ? HitBadness.ShieldsHit : HitBadness.NoHit;
      state.shieldsColor = f % 8 < 4 ? 0xA0 : 0; // Damaged shields at their worst
      state.count256 = f & 0xFF;
      if (state.redAlertLife > 0) state.redAlertLife--;
      shown.push(limiter.apply(signalColors(state).background, state));
    }
    const changes = shown.map((c, f) => (f > 0 && c !== shown[f - 1] ? 1 : 0));
    for (let f = 0; f + 60 <= changes.length; f++) {
      const inOneSecond = changes.slice(f, f + 60).reduce<number>((a, b) => a + b, 0);
      expect(inOneSecond).toBeLessThanOrEqual(6); // A flash is two changes
    }
    expect(new Set(shown).size).toBeGreaterThanOrEqual(3);
  });

  it('follows a change of view at once, but not when the views change quickly', () => {
    const limiter = new FlashLimiter();
    const shownAt = (loop: number, view: ViewMode) => {
      state.count256 = loop;
      state.viewMode = view;
      return limiter.apply(background(), state);
    };
    shownAt(0, ViewMode.Front);
    expect(shownAt(20, ViewMode.LongRangeScan)).toBe(0xA0);
    expect(shownAt(22, ViewMode.Front)).toBe(0xA0);
    expect(shownAt(29, ViewMode.Front)).toBe(0xA0);
    expect(shownAt(30, ViewMode.Front)).toBe(0);
  });

  it('still changes to the color of the view when the game is paused just after a change of view', () => {
    const limiter = new FlashLimiter();
    const drawn = (count: number) => Array.from({ length: count }, () => {
      if (!state.isPaused) state.count256 = (state.count256 + 1) & 0xFF;
      return limiter.apply(background(), state);
    });
    state.viewMode = ViewMode.LongRangeScan;
    drawn(20);
    state.viewMode = ViewMode.Front;
    drawn(20);
    state.viewMode = ViewMode.LongRangeScan;
    drawn(2);
    state.viewMode = ViewMode.Front;
    drawn(3);
    state.isPaused = true;
    expect(drawn(7)).toEqual([0xA0, 0xA0, 0xA0, 0xA0, 0xA0, 0, 0]); // 10 pictures after the change to blue
  });

  it('is limited in the picture itself, in every view that has it', () => {
    const { screen, pixel } = fakeScreen();
    const renderer = new CompositeRenderer(screen, new DisplayOptions());
    state.pixelColumn.fill(-1);
    let last = '';
    const changes: number[] = [];
    for (let f = 0; f < 600; f++) {
      state.count256 = f & 0xFF;
      state.shieldsColor = f % 4 < 2 ? 0xA0 : 0;
      state.viewMode = f % 3 === 0 ? ViewMode.LongRangeScan : f % 3 === 1 ? ViewMode.Front : ViewMode.Aft;
      renderer.render(state);
      const color = pixel(0, PF_Y_OFFSET).join();
      if (color !== last) changes.push(f);
      last = color;
    }
    expect(changes.length).toBeGreaterThan(10);
    changes.slice(1).forEach((f, i) => expect(f - changes[i]).toBeGreaterThanOrEqual(10));
  });
});

describe('a damage report', () => {
  beforeEach(() => {
    state.queuedTitlePhrase = 0x61;
    state.newVelocity = 0;
    for (let i = 0; i < 5; i++) loop.tick();
    expect(titleText(state)).toBe('SHIELDS DAMAGED');
  });

  const textsOf = (loops: number) => new Set(Array.from({ length: loops }, () => {
    loop.tick();
    return titleText(state);
  }));

  it('stops when the ship docks', () => {
    state.galaxyMap[state.currentSector] = 5;
    spawnStarbase(state);
    state.setX(2, coordFromSigned(0));
    state.setY(2, coordFromSigned(10));
    state.setZ(2, coordFromSigned(300));
    expect(textsOf(1000)).toEqual(new Set(['ORBIT ESTABLISHED', 'STANDBY', 'TRANSFER COMPLETE', '']));
  });

  it('stops when the mission ends', () => {
    endMission(state, 'aborted');
    expect(textsOf(300)).toEqual(new Set(['']));
  });
});

describe('title line', () => {
  it('shows the segments of a phrase one after another', () => {
    state.newTitlePhrase = 0x1C;
    loop.tick();
    expect(titleText(state)).toBe('ORBIT ESTABLISHED');
    for (let i = 0; i < 59; i++) loop.tick();
    expect(titleText(state)).toBe('STANDBY');
    for (let i = 0; i < 60; i++) loop.tick();
    expect(titleText(state)).toBe('');
  });

  it('repeats an enqueued phrase whenever nothing else is shown (asm lines 7722-7731)', () => {
    state.queuedTitlePhrase = 0x61;
    loop.tick();
    expect(titleText(state)).toBe('SHIELDS DAMAGED');
    state.newTitlePhrase = 0xF1;
    loop.tick();
    expect(titleText(state)).toBe('AFT VIEW');
    for (let i = 0; i < 60; i++) loop.tick();
    expect(titleText(state)).toBe('SHIELDS DAMAGED');
  });
});
