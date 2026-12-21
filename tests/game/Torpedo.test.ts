import { describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';
import { fireTorpedo } from '../../src/game/Combat';
import { spawnZylons } from '../../src/game/Maneuver';
import { engageHyperwarp } from '../../src/game/Hyperwarp';
import { PlayerRenderer } from '../../src/display/PlayerRenderer';
import { ViewMode, ShapeType } from '../../src/types';
import { PF_WIDTH, PF_HEIGHT, PF_LINES } from '../../src/constants';

function newGame(viewMode: ViewMode = ViewMode.Front, speed = 0) {
  const state = new GameState();
  state.reset();
  state.viewMode = viewMode;
  state.newVelocity = speed;
  return { state, loop: new GameLoop(state) };
}

function tick(loop: GameLoop, frames: number) {
  for (let f = 0; f < frames; f++) loop.tick();
}

/** Height in scan lines of whatever the PLAYER renderer actually paints */
function paintedLines(state: GameState): number {
  const data = new Uint8ClampedArray(PF_WIDTH * PF_LINES * 4);
  const image = { data, width: PF_WIDTH, height: PF_LINES } as unknown as ImageData;
  new PlayerRenderer().renderPlayers(state, image, 0);
  let lines = 0;
  for (let r = 0; r < PF_LINES; r++) {
    if (data.subarray(r * PF_WIDTH * 4, (r + 1) * PF_WIDTH * 4).some(v => v !== 0)) lines++;
  }
  return lines;
}

describe('player torpedo flight', () => {
  for (const [name, view] of [['Front', ViewMode.Front], ['Aft', ViewMode.Aft]] as const) {
    it(`is painted from both barrels in ${name} view, from below center`, () => {
      const { state, loop } = newGame(view);
      fireTorpedo(state);
      fireTorpedo(state);
      tick(loop, 10);

      const cols = [state.pixelColumn[3], state.pixelColumn[4]].sort((a, b) => a - b);
      expect(cols[0]).toBeGreaterThan(0);
      expect(cols[0]).toBeLessThan(80);
      expect(cols[1]).toBeGreaterThan(80);
      expect(cols[1]).toBeLessThan(PF_WIDTH);
      for (const i of [3, 4]) {
        expect(state.pixelRow[i]).toBeGreaterThan(48);
        expect(state.pixelRow[i]).toBeLessThan(PF_HEIGHT);
      }
      expect(paintedLines(state)).toBeGreaterThan(0);
    });

    it(`shrinks with distance in ${name} view and disappears beyond $2000`, () => {
      const { state, loop } = newGame(view);
      fireTorpedo(state);
      tick(loop, 10);
      const near = paintedLines(state);
      tick(loop, 25);
      const far = paintedLines(state);
      expect(far).toBeGreaterThan(0);
      expect(far).toBeLessThan(near);
      tick(loop, 55); // 90 * 102 > $2000
      expect(paintedLines(state)).toBe(0);
    });
  }

  it('moves 102 KM per game loop regardless of ship speed', () => {
    const { state, loop } = newGame(ViewMode.Front, 32);
    fireTorpedo(state);
    tick(loop, 10);
    expect(state.obj.zHi[3] * 256 + state.obj.zLo[3]).toBe(1 + 10 * 102);
  });

  it('is off-screen once its lifetime is over', () => {
    const { state, loop } = newGame();
    fireTorpedo(state);
    tick(loop, 10);
    state.torpedoLife[0] = 0;
    tick(loop, 1);
    expect(state.pixelColumn[3]).toBe(-1);
  });

  it('does not move or hide the hyperwarp marker that reuses its slot', () => {
    const { state, loop } = newGame();
    fireTorpedo(state);
    engageHyperwarp(state);
    tick(loop, 1);
    expect(state.shapeType[3]).toBe(ShapeType.HyperwarpMarker);
    expect(state.obj.zHi[3]).toBe(0x1F);
    expect(state.obj.zLo[3]).toBe(0);
    expect(state.pixelColumn[3]).toBeGreaterThanOrEqual(0);
  });
});

describe('firing rate (asm TRIGGER, line 6514)', () => {
  it('blocks a barrel for its first 23 game loops, then allows it again', () => {
    const { state, loop } = newGame();
    expect(fireTorpedo(state)).toBe(true);  // barrel 0
    expect(fireTorpedo(state)).toBe(true);  // barrel 1
    expect(fireTorpedo(state)).toBe(false); // barrel 0 again: too soon
    tick(loop, 23);
    expect(state.torpedoLife[0]).toBe(232);
    expect(fireTorpedo(state)).toBe(false);
    tick(loop, 1);
    expect(fireTorpedo(state)).toBe(true);
  });

  it('fires from the same barrel when torpedoes are damaged', () => {
    const { state, loop } = newGame();
    state.subsystemDamage[0] = 1;
    fireTorpedo(state);
    tick(loop, 24);
    fireTorpedo(state);
    expect(state.torpedoLife).toEqual([255, 0]);
  });
});

describe('torpedo targets', () => {
  for (const [name, view, zSign, zHi] of [
    ['Front', ViewMode.Front, 1, 0x06], ['Aft', ViewMode.Aft, 0, 0xF9],
  ] as const) {
    it(`hits and removes a target in ${name} view, scoring once`, () => {
      const { state, loop } = newGame(view);
      state.obj.zSign[2] = zSign;
      state.obj.zHi[2] = zHi;
      state.obj.zLo[2] = 0x80;
      state.obj.xHi[2] = 0xFF; // x = y = -256: in the path of the left torpedo
      state.obj.yHi[2] = 0xFF;
      state.shapeType[2] = ShapeType.ZylonFighter;
      fireTorpedo(state);
      tick(loop, 60);
      expect(state.killCount).toBe(1);
      expect(state.torpedoLife[0]).toBe(0);
      expect(state.pixelColumn[2]).toBe(-1);

      state.barrelNr = 0;
      fireTorpedo(state);
      tick(loop, 60);
      expect(state.killCount).toBe(1);
    });
  }

  for (const [name, view, zSign, zHi] of [
    ['Front', ViewMode.Front, 1, 0x20], ['Aft', ViewMode.Aft, 0, 0xDF],
  ] as const) {
    it(`does not hit a ship too far away to be seen in ${name} view (asm lines 3736-3737)`, () => {
      const { state, loop } = newGame(view);
      state.setX(0, { sign: 1, hi: 0, lo: 0 });
      state.setY(0, { sign: 1, hi: 0, lo: 0 });
      state.setZ(0, { sign: zSign, hi: zHi, lo: 0x80 });
      state.shapeType[0] = ShapeType.ZylonFighter;
      fireTorpedo(state);
      tick(loop, 60);
      expect(state.killCount).toBe(0);
    });
  }

  it('does not hit empty target slots while flying and steering', () => {
    const { state, loop } = newGame(ViewMode.Front, 32);
    fireTorpedo(state);
    for (let f = 0; f < 200; f++) {
      loop.rotateField(f & 32 ? 1 : -1, f & 16 ? 1 : -1);
      loop.tick();
    }
    expect(state.killCount).toBe(0);
    expect(state.torpedoLife[0]).toBe(55);
  });

  it('spawns Zylons near the view axis on both sides', () => {
    const { state } = newGame();
    state.currentSector = 0;
    state.galaxyMap[0] = 2;
    const sides = new Set<number>();
    for (let n = 0; n < 60; n++) {
      spawnZylons(state);
      const x = state.getX(0);
      sides.add(x.sign);
      const abs = x.sign ? x.hi * 256 + x.lo : 0x10000 - (x.hi * 256 + x.lo);
      expect(abs).toBeLessThanOrEqual(0x1000);
    }
    expect(sides.size).toBe(2);
  });
});
