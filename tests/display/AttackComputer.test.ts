import { beforeEach, describe, it, expect } from 'vitest';
import { PF_LINES, PF_WIDTH, PF_Y_OFFSET } from '../../src/constants';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { atariColorToRGB } from '../../src/display/AtariPalette';
import { renderAttackComputer } from '../../src/display/AttackComputerRenderer';
import { CompositeRenderer } from '../../src/display/CompositeRenderer';
import { DisplayOptions } from '../../src/display/DisplayOptions';
import { LOCK_ON, updateAttackComputer } from '../../src/game/AttackComputer';
import { fireTorpedo, removeTarget } from '../../src/game/Combat';
import { processCommands } from '../../src/game/Commands';
import { spawnStarbase } from '../../src/game/Docking';
import { coordFromSigned } from '../../src/math/PositionVector';
import { GameCommand, ShapeType, SubSystem, ViewMode } from '../../src/types';
import { fakeScreen } from '../helpers/RecordingCanvas';

const DIM = atariColorToRGB(0xA6).join();
const BRIGHT = atariColorToRGB(0xAA).join();
let state: GameState;

beforeEach(() => {
  state = new GameState();
  state.reset();
  state.newVelocity = 0;
  state.count256 = 1;
  state.drainAttComp = 2;
});

/** Rows of the space view as text: `.` nothing, `-` lines, `#` blip and markers */
function picture(left = 0, right = PF_WIDTH - 1, top = 0, bottom = PF_LINES / 2 - 1): string[] {
  const image = { width: PF_WIDTH, height: PF_LINES, data: new Uint8ClampedArray(PF_WIDTH * PF_LINES * 4) };
  renderAttackComputer(state, image as unknown as ImageData, 0);
  const at = (column: number, line: number) => {
    const i = (line * PF_WIDTH + column) * 4;
    if (image.data[i + 3] === 0) return '.';
    const color = image.data.slice(i, i + 3).join();
    return color === DIM ? '-' : color === BRIGHT ? '#' : '?';
  };
  return Array.from({ length: bottom - top + 1 }, (_, r) => Array.from({ length: right - left + 1 }, (_, c) => {
    expect(at(left + c, 2 * (top + r) + 1)).toBe(at(left + c, 2 * (top + r))); // 2 lines per row
    return at(left + c, 2 * (top + r));
  }).join(''));
}

const isEmpty = () => picture().every(row => /^\.+$/.test(row));

function placeTarget(x: number, y: number, z: number): void {
  state.shapeType[0] = ShapeType.ZylonFighter;
  state.setX(0, coordFromSigned(x));
  state.setY(0, coordFromSigned(y));
  state.setZ(0, coordFromSigned(z));
}

/** Loops until the whole blip has been drawn for the current position */
function settle(): void {
  for (let i = 0; i < 22; i++) updateAttackComputer(state);
}

describe('lines of the front view (DRAWLINESTAB, asm lines 10610-10628)', () => {
  it('draws the display', () => {
    expect(picture(119, 148, 70, 86)).toEqual([
      '------------------------------',
      '-.............-..............-',
      '-.............-..............-',
      '-.............-..............-',
      '-.............-..............-',
      '-......---------------.......-',
      '-......-.............-.......-',
      '-......-.............-.......-',
      '--------.............---------',
      '-......-.............-.......-',
      '-......-.............-.......-',
      '-......---------------.......-',
      '-.............-..............-',
      '-.............-..............-',
      '-.............-..............-',
      '-.............-..............-',
      '------------------------------',
    ]);
  });

  it('draws cross hairs around row 50 and column 80', () => {
    const rows = picture();
    expect(rows[50]).toBe('.'.repeat(62) + '-'.repeat(15) + '.'.repeat(7) + '-'.repeat(15) + '.'.repeat(61));
    const vertical = rows.flatMap((row, i) => (row[80] === '-' ? [i] : []));
    expect(vertical).toEqual([40, 41, 42, 43, 44, 45, 46, 54, 55, 56, 57, 58, 59, 60]);
  });
});

describe('where it is shown', () => {
  it('has only the horizontal cross hairs in the aft view', () => {
    state.viewMode = ViewMode.Aft;
    expect(picture().flatMap((row, i) => (row.includes('-') ? [i] : []))).toEqual([50]);
  });

  it('is off with the computer, also when that is destroyed, but not when it is damaged', () => {
    for (const view of [ViewMode.Front, ViewMode.Aft]) {
      state.viewMode = view;
      state.drainAttComp = 0;
      expect(isEmpty()).toBe(true);
      state.drainAttComp = 2;
      state.subsystemDamage[SubSystem.Computer] = 1;
      expect(isEmpty()).toBe(false);
      state.subsystemDamage[SubSystem.Computer] = 2;
      expect(isEmpty()).toBe(true);
      state.subsystemDamage[SubSystem.Computer] = 0;
    }
    state.viewMode = ViewMode.LongRangeScan;
    expect(isEmpty()).toBe(true);
    state.viewMode = ViewMode.GalacticChart;
    expect(isEmpty()).toBe(true);
  });

  it('is behind ships, but in front of a starbase, and on top in modern graphics', () => {
    const { screen, pixel } = fakeScreen();
    const renderer = new CompositeRenderer(screen, new DisplayOptions());
    const crossHair = () => pixel(70, PF_Y_OFFSET + 100).join() === DIM;
    placeTarget(0, 0, 0x300);
    [state.pixelColumn[0], state.pixelRow[0]] = [73, 50]; // A fighter whose left edge is at column 70
    [state.pixelColumn[1], state.pixelColumn[2], state.pixelColumn[3], state.pixelColumn[4]] = [-1, -1, -1, -1];
    renderer.render(state);
    expect(crossHair()).toBe(false);
    expect(pixel(65, PF_Y_OFFSET + 100).join()).toBe(DIM);
    renderer.renderAroundSpaceView(state);
    expect(crossHair()).toBe(true);

    spawnStarbase(state);
    state.setZ(2, coordFromSigned(0x300));
    [state.pixelColumn[2], state.pixelRow[2]] = [70, 50];
    renderer.render(state);
    expect(crossHair()).toBe(true);
  });
});

describe('blip (asm lines 4428-4502)', () => {
  const topLeft = () => {
    state.lockOnMarkers = 0; // Only the blip
    const rows = picture();
    const top = rows.findIndex(row => row.slice(119, 149).includes('#'));
    return top < 0 ? null : [Math.min(...rows.filter(r => r.includes('#')).map(r => r.indexOf('#'))), top];
  };

  it('grows by a row per loop, waits and looks at the target again after 11 loops', () => {
    placeTarget(0x0100, 0, 0x4000);
    settle();
    expect(picture(132, 137, 76, 80)).toEqual(['#....#', '#.##.#', '######', '#.##.#', '#....#']);
    while (state.blipRowsShown > 0) updateAttackComputer(state);
    const heights = Array.from({ length: 11 }, () => {
      updateAttackComputer(state);
      return state.blipRowsShown;
    });
    expect(heights).toEqual([1, 2, 3, 4, 5, 5, 5, 5, 5, 5, 0]);
  });

  it.each([
    [0, 0, 131, 76], [-1, -1, 130, 77], [0x0500, 0x0200, 136, 74],
    [0x7000, 0x7000, 142, 71], [-0x7000, -0x7000, 120, 81],
  ])('shows a target at x %i, y %i with its corner at %i,%i', (x, y, column, row) => {
    placeTarget(x, y, 0x4000);
    settle();
    expect(topLeft()).toEqual([column, row]);
  });

  it('goes out when the target is gone, and starts anew after T, S, C and a change of view', () => {
    placeTarget(0x0500, 0, 0x4000);
    settle();
    expect(topLeft()).not.toBeNull();
    removeTarget(state, 0);
    settle();
    expect(topLeft()).toBeNull();

    for (const [name, command] of Object.entries({
      T: GameCommand.Tracking, S: GameCommand.Shields, F: GameCommand.FrontView,
    })) {
      placeTarget(0x0500, 0, 0x4000);
      settle();
      processCommands(state, [command]);
      expect(topLeft(), name).toBeNull();
      settle();
      expect(topLeft(), name).not.toBeNull();
    }
  });
});

describe('lock-on (asm lines 4545-4581)', () => {
  const [x, y, z] = [LOCK_ON.x, LOCK_ON.y, LOCK_ON.z];

  it.each([
    [0x01FF, 0, 0x0B00, x | y | z], [0x01FF, 0, 0x0C00, x | y], [-0x0200, 0, 0x0B00, x | y | z],
    [0x0200, 0, 0x0B00, 0], [-0x0201, 0, 0x0B00, 0],
    [0, 0x01FF, 0x0B00, x | y | z], [0, 0x0200, 0x0B00, x], [0, -0x0200, 0x0B00, x | y | z], [0, -0x0201, 0x0B00, x],
  ])('at x %i, y %i, z %i lights the markers %i', (tx, ty, tz, markers) => {
    placeTarget(tx, ty, tz);
    settle();
    expect(state.lockOnMarkers).toBe(markers);
  });

  it('shows the markers at both sides of the blip and below it', () => {
    placeTarget(0, 0, 0x0B00);
    settle();
    expect(picture(119, 148, 76, 76)[0]).toMatch(/^-####.*####-$/);
    expect(picture(119, 148, 80, 80)[0]).toMatch(/^-####.*####-$/);
    expect(picture(119, 148, 84, 85)).toEqual(Array(2).fill('-........##...-..##..........-'));
  });

  it('needs the front view', () => {
    placeTarget(0, 0, 0x0B00);
    state.viewMode = ViewMode.Aft;
    settle();
    expect(state.lockOnMarkers).toBe(0);
  });

  it('is lost for a while after a shot without full lock-on, but not with it', () => {
    placeTarget(0, 0, 0x0C00);
    settle();
    fireTorpedo(state);
    settle();
    expect(state.lockOnMarkers).toBe(0);
    for (let i = 0; i < 11 * 12; i++) updateAttackComputer(state);
    expect(state.lockOnMarkers).toBe(x | y);

    placeTarget(0, 0, 0x0B00);
    settle();
    fireTorpedo(state);
    settle();
    expect(state.lockOnMarkers).toBe(x | y | z);
  });

  it('works in the running game and never steers a torpedo', () => {
    state.galaxyMap.fill(0);
    state.galaxyMap[0] = 1;
    placeTarget(0x0100, 0x0100, 0x0800);
    const loop = new GameLoop(state);
    for (let i = 0; i < 12; i++) loop.tick();
    expect(state.lockOnMarkers).toBe(x | y | z);
    fireTorpedo(state);
    for (let i = 0; i < 5; i++) loop.tick();
    expect([state.obj.xVel[3], state.obj.yVel[3]]).toEqual([0, 0]);
  });
});
