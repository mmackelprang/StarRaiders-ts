import { beforeEach, describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';
import { removeTarget } from '../../src/game/Combat';
import { updateTracking } from '../../src/game/Tracking';
import { CCS } from '../../src/data/CharacterSet';
import { atariColorToRGB } from '../../src/display/AtariPalette';
import { CompositeRenderer } from '../../src/display/CompositeRenderer';
import { ControlPanelRenderer } from '../../src/display/ControlPanelRenderer';
import { DisplayOptions } from '../../src/display/DisplayOptions';
import { readInstruments } from '../../src/display/Instruments';
import { panelBackground } from '../../src/display/Signals';
import { coordFromSigned } from '../../src/math/PositionVector';
import { ShapeType, SubSystem, ViewMode } from '../../src/types';
import { fakeScreen } from '../helpers/RecordingCanvas';

let state: GameState;

beforeEach(() => {
  state = new GameState();
  state.reset();
  state.drainAttComp = 2;
});

function track(x: number, y: number, z: number, slot = 0) {
  state.plTracked = slot;
  state.shapeType[slot] = ShapeType.ZylonFighter;
  state.setX(slot, coordFromSigned(x));
  state.setY(slot, coordFromSigned(y));
  state.setZ(slot, coordFromSigned(z));
  updateTracking(state);
  const { theta, phi, range } = readInstruments(state);
  return [theta, phi, range];
}

describe('bearings and range (UPDPANEL, asm lines 9790-9823)', () => {
  // Expected values come from running the ROM's own code
  it.each([
    [0, 0, 1, '+00', '+00', '+000'],
    [0x1234, -0x1234, 0x2ABC, '+07', '-07', '+164'],
    [-1, 0xFFFF, 0xFFFF, '-00', '+99', '+∞  '],
    [-0x7F00, 0x7F00, -0x7F00, '-49', '+49', '-490'],
    [-65535, 0xFEFF, 0xFEFF, '-99', '+99', '+995'],
    [0x0300, -0x0300, -0x0010, '+01', '-00', '-005'],
  ])('shows x %i, y %i, z %i as %s %s %s', (x, y, z, ...expected) => {
    expect(track(x, y, z)).toEqual(expected);
  });

  it('reads -99 -99 -infinity until something was tracked', () => {
    updateTracking(state);
    expect(readInstruments(state)).toMatchObject({ theta: '-99', phi: '-99', range: '-∞  ', target: '0' });
  });

  it('works with the attack computer switched off', () => {
    state.drainAttComp = 0;
    expect(track(0x1234, 0, 0x2ABC)[2]).toBe('+164');
  });

  it.each([1, 2])('freezes at the last values with computer damage %i, until it is repaired', damage => {
    const before = track(0x1234, 0x0800, 0x2ABC);
    state.subsystemDamage[SubSystem.Computer] = damage;
    expect(track(-0x3000, -0x3000, 0x1000)).toEqual(before);
    state.subsystemDamage[SubSystem.Computer] = 0;
    expect(track(-0x3000, -0x3000, 0x1000)).not.toEqual(before);
  });

  it('keeps the last position of a target that is gone, and turns to the other one', () => {
    const before = track(0x1234, 0x0800, 0x2ABC);
    removeTarget(state, 0);
    updateTracking(state);
    expect(readInstruments(state).range).toBe(before[2]);
    track(0x500, 0x500, 0x1000, 1);
    state.plTracked = 0;
    updateTracking(state);
    expect(readInstruments(state)).toMatchObject({ target: '1', range: '+060' });
  });

  it('never changes the state', () => {
    track(0x1234, 0x0800, 0x2ABC);
    const before = JSON.stringify(state);
    readInstruments(state);
    expect(JSON.stringify(state)).toBe(before);
  });
});

describe('status bar', () => {
  const bar = () => {
    const panel = new ControlPanelRenderer();
    panel.updateFromState(state);
    return panel.panelBuf.map(entry => entry & 0x3F);
  };

  it('shows bearings, range and target number', () => {
    track(0x1234, -0x1234, 0x2ABC, 1);
    expect(bar().slice(23, 26)).toEqual([CCS.PLUS, 0, 7]);
    expect(bar().slice(29, 32)).toEqual([CCS.MINUS, 0, 7]);
    expect(bar().slice(35, 39)).toEqual([CCS.PLUS, 1, 6, 4]);
    expect(bar()[19]).toBe(1);
  });

  it('shows infinity', () => {
    track(0, 0, 0xFF00);
    expect(bar().slice(35, 39)).toEqual([CCS.PLUS, CCS.INFINITY, CCS.SPC, CCS.SPC]);
    state.velocityLo = 255; // Highest speed of a warp
    expect(bar().slice(2, 4)).toEqual([CCS.INFINITY, CCS.SPC]);
  });

  it('puts a C before the target number while the tracking computer is on (asm lines 7251-7257)', () => {
    expect(bar()[17]).toBe(CCS.T);
    state.isTrackCompOn = true;
    expect(bar()[17]).toBe(CCS.C);
  });
});

describe('colour of the status and title bars (asm lines 8792-8826)', () => {
  it('blinks pink below 1000 units of energy', () => {
    const colors = () => [0, 127, 128, 255].map(n => {
      state.count256 = n;
      return panelBackground(state);
    });
    state.energyHi = 0x10;
    expect(colors()).toEqual([0x90, 0x90, 0x90, 0x90]);
    state.energyHi = 0x09;
    expect(colors()).toEqual([0x90, 0x90, 0x44, 0x44]);
    state.isGameOver = true;
    expect(colors()).toEqual([0x90, 0x90, 0x90, 0x90]);
  });

  it('reaches both bars, and all of the Galactic Chart', () => {
    const { screen, pixel } = fakeScreen();
    const renderer = new CompositeRenderer(screen, new DisplayOptions());
    state.energyHi = 0;
    state.count256 = 200;
    renderer.render(state);
    const pink = atariColorToRGB(0x44);
    expect([pixel(0, 0), pixel(159, 223)]).toEqual([pink, pink]);
    expect(pixel(0, 100)).not.toEqual(pink);
    state.viewMode = ViewMode.GalacticChart;
    renderer.render(state);
    expect([pixel(0, 0), pixel(0, 100), pixel(0, 190), pixel(0, 223)]).toEqual([pink, pink, pink, pink]);
  });

  it('is there in modern graphics too', () => {
    const { screen, pixel } = fakeScreen();
    state.energyHi = 0;
    state.count256 = 200;
    new CompositeRenderer(screen, new DisplayOptions()).renderAroundSpaceView(state);
    expect([pixel(0, 0), pixel(159, 223)]).toEqual([atariColorToRGB(0x44), atariColorToRGB(0x44)]);
  });

  it('is orange while the shields are on but fail', () => {
    const loop = new GameLoop(state);
    const seen = (damage: number, drainShields: number) => {
      state.subsystemDamage[SubSystem.Shields] = damage;
      state.drainShields = drainShields;
      const colors = new Set<number>();
      for (let i = 0; i < 200; i++) {
        loop.tick();
        colors.add(panelBackground(state));
      }
      return [...colors].sort();
    };
    expect(seen(0, 8)).toEqual([0x90]);
    expect(seen(1, 8)).toEqual([0x90, 0x26]);
    expect(seen(2, 0)).toEqual([0x90]);
    expect(seen(2, 8)).toEqual([0x26]);
  });
});
