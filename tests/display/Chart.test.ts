import { beforeEach, describe, it, expect } from 'vitest';
import { PF_LINES, PF_WIDTH, PF_Y_OFFSET } from '../../src/constants';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { atariColorToRGB } from '../../src/display/AtariPalette';
import { CompositeRenderer } from '../../src/display/CompositeRenderer';
import { DisplayOptions } from '../../src/display/DisplayOptions';
import { GalacticChartRenderer } from '../../src/display/GalacticChartRenderer';
import { romCharBitmap } from '../../src/data/RomCharset';
import { controlShip, processCommands } from '../../src/game/Commands';
import { engageHyperwarp } from '../../src/game/Hyperwarp';
import { InputState } from '../../src/input/InputState';
import { seedRandom } from '../../src/math/FixedPoint';
import { GameCommand, MissionLevel, SubSystem, ViewMode } from '../../src/types';
import { fakeScreen } from '../helpers/RecordingCanvas';

let state: GameState;
let loop: GameLoop;

beforeEach(() => {
  seedRandom(5);
  state = new GameState();
  state.reset();
  state.newVelocity = 0;
  state.galaxyMap.fill(0);
  state.galaxyMap[0] = 1; // The mission goes on
  state.viewMode = ViewMode.GalacticChart;
  loop = new GameLoop(state);
});

type Picture = (column: number, line: number) => string;

function chart(): Picture {
  const data = new Uint8ClampedArray(PF_WIDTH * PF_LINES * 4);
  new GalacticChartRenderer().render(state, { data, width: PF_WIDTH, height: PF_LINES } as unknown as ImageData, 0);
  return (column, line) => data.slice((line * PF_WIDTH + column) * 4, (line * PF_WIDTH + column) * 4 + 3).join();
}

const BACKGROUND = atariColorToRGB(0x90).join();

/** Read a row of the text under the chart back from its pixels, with the colour of each letter */
function textRow(row: number): { text: string; colors: string[] } {
  const picture = chart();
  let text = '';
  const colors: string[] = [];
  for (let c = 0; c < 20; c++) {
    const pixels = Array.from({ length: 64 }, (_, i) => picture(c * 8 + (i & 7), 160 + row * 8 + (i >> 3)));
    const bits = Array.from({ length: 8 }, (_, y) =>
      pixels.slice(y * 8, y * 8 + 8).reduce((byte, p) => byte * 2 + (p === BACKGROUND ? 0 : 1), 0));
    const code = Array.from({ length: 0x40 }, (_, i) => 0x20 + i).find(i => bits.every((b, y) => b === romCharBitmap(i)[y]));
    text += String.fromCharCode(code ?? 0x3F);
    colors.push(pixels.find(p => p !== BACKGROUND) ?? BACKGROUND);
  }
  return { text, colors };
}

/** Pixels that the chart draws differently in another game loop: the two markers */
function markers(): [number, number][] {
  const [a, b] = [chart(), (state.count256 ^= 0x55, chart())];
  state.count256 ^= 0x55;
  const found: [number, number][] = [];
  for (let line = 0; line < PF_LINES; line++) {
    for (let column = 0; column < PF_WIDTH; column++) if (a(column, line) !== b(column, line)) found.push([column, line]);
  }
  return found;
}

const steer = (joystickX: number, joystickY: number, loops: number) => {
  for (let i = 0; i < loops; i++) {
    controlShip(state, loop, Object.assign(new InputState(), { joystickX, joystickY }));
    loop.tick();
  }
};

describe('markers (asm lines 7551-7578)', () => {
  it('shows our position and the destination as dots in the right sectors', () => {
    [state.warpDepartureColumn, state.warpDepartureRow] = [0, 1];
    [state.warpArrivalColumn, state.warpArrivalRow] = [0x7F, 0x7E];
    const found = markers();
    expect(found).toHaveLength(8); // Two dots of 2 x 2
    // Sectors are 8 pixels wide from column 16 and 16 lines tall from line 16
    const [ours, chosen] = [found.slice(0, 4), found.slice(4)];
    expect(ours.every(([c, l]) => c >= 16 && c < 24 && l >= 16 && l < 32)).toBe(true);
    expect(chosen.every(([c, l]) => c >= 136 && c <= 144 && l >= 128 && l < 144)).toBe(true);
  });

  it('moves the destination by one pixel in every other loop, and wraps around', () => {
    const at = () => Math.max(...markers().map(([column]) => column));
    const start = at();
    steer(1, 0, 8);
    expect(at() - start).toBe(4);
    state.warpArrivalColumn = 0x7F;
    steer(1, 0, 2);
    expect(state.warpArrivalColumn).toBe(0);
  });

  it('changes nothing in the state', () => {
    const before = JSON.stringify(state);
    chart();
    expect(JSON.stringify(state)).toBe(before);
  });
});

describe('text under the chart', () => {
  it('shows energy and targets of the chosen sector, which are those that count on warping', () => {
    state.galaxyMap[0x4C] = 3;
    [state.warpArrivalColumn, state.warpArrivalRow] = [0x60, 0x47];
    loop.tick();
    expect(textRow(1).text).toMatch(/^TARGETS:3 /);
    expect(textRow(0).text).toMatch(/^WARP ENERGY:\d{3}0 {4}$/);
    const shown = Number(textRow(0).text.slice(12, 16));
    expect(shown).toBeGreaterThan(100);

    processCommands(state, [GameCommand.FrontView, GameCommand.Hyperwarp]);
    const tickWhile = (isWaiting: () => boolean) => { while (isWaiting()) loop.tick(); };
    tickWhile(() => state.warpState !== 0xFF);
    // The marker is followed in whole pixels, so the energy may differ a little
    expect(Math.abs(state.warpEnergy * 10 - shown)).toBeLessThanOrEqual(30);
    tickWhile(() => state.warpState !== 0);
    expect(state.currentSector).toBe(0x4C);
    expect(state.galaxyMap[state.currentSector]).toBe(3);
  });

  it('is live before the joystick is touched, and follows Zylon ships that move', () => {
    state.galaxyMap[0x48] = 2;
    loop.tick();
    expect(textRow(0).text).toBe('WARP ENERGY:0100    ');
    expect(textRow(1).text).toMatch(/^TARGETS:2/);
    state.galaxyMap[0x48] = 4;
    loop.tick();
    expect(textRow(1).text).toMatch(/^TARGETS:4/);
    state.galaxyMap[0x48] = 5;
    loop.tick();
    expect(textRow(1).text).toMatch(/^TARGETS:0/); // A starbase is no target
  });

  it('counts the star date every 41 loops, in every view, up to 99.99 (asm lines 8864-8881)', () => {
    expect(textRow(2).text).toBe('STAR DATE:00.00     ');
    loop.tick();
    expect(textRow(2).text).toBe('STAR DATE:00.01     ');
    state.viewMode = ViewMode.Front;
    for (let i = 0; i < 41 * 3; i++) loop.tick();
    state.viewMode = ViewMode.GalacticChart;
    expect(textRow(2).text).toBe('STAR DATE:00.04     ');
    state.starDate = 9999;
    for (let i = 0; i < 41; i++) loop.tick();
    expect(textRow(2).text).toBe('STAR DATE:00.00     ');
  });

  it('colours the letter of a damaged or destroyed subsystem', () => {
    const [fine, damaged, destroyed] = [0xB8, 0xFC, 0x5E].map(c => atariColorToRGB(c).join());
    expect(textRow(1).text.slice(10)).toBe('DC:PESCLR ');
    for (const [i, system] of [
      SubSystem.Photons, SubSystem.Engines, SubSystem.Shields, SubSystem.Computer, SubSystem.SectorScan, SubSystem.SubSpaceRadio,
    ].entries()) {
      for (const [level, color] of [[0, fine], [1, damaged], [2, destroyed]] as const) {
        state.subsystemDamage[system] = level;
        const { colors } = textRow(1);
        expect(colors[13 + i], `letter ${i} at ${level}`).toBe(color);
        expect(colors.slice(13, 19).filter(c => c !== fine).length).toBe(level === 0 ? 0 : 1);
      }
      state.subsystemDamage[system] = 0;
    }
  });
});

describe('sub-space radio (asm lines 7541-7544 and 7642-7645)', () => {
  const grid = () => {
    const picture = chart();
    const at = markers().map(String);
    const pixels: string[] = [];
    for (let line = 0; line < 144; line++) for (let c = 0; c < PF_WIDTH; c++) pixels.push(at.includes(String([c, line])) ? '' : picture(c, line));
    return pixels.join('|');
  };

  it.each([1, 2])('leaves the chart as it was at damage %i, until it is repaired', damage => {
    loop.tick();
    const before = grid();
    state.subsystemDamage[SubSystem.SubSpaceRadio] = damage;
    state.galaxyMap[0x22] = 4;
    loop.tick();
    expect(grid()).toBe(before);
    state.subsystemDamage[SubSystem.SubSpaceRadio] = 0;
    loop.tick();
    expect(grid()).not.toBe(before);
  });

  it('still counts targets while damaged, but not when destroyed', () => {
    loop.tick();
    state.galaxyMap[0x48] = 3;
    state.subsystemDamage[SubSystem.SubSpaceRadio] = 2;
    loop.tick();
    expect(textRow(1).text).toMatch(/^TARGETS:0/);
    state.subsystemDamage[SubSystem.SubSpaceRadio] = 1;
    loop.tick();
    expect(textRow(1).text).toMatch(/^TARGETS:3/);
  });
});

describe('arrival above Novice when not steering by the marker (asm lines 4779-4784)', () => {
  const CHOSEN = [0x54, 0x35];

  /** Offsets of the arrival from the chosen position after warps with a view open */
  function offsets(level: MissionLevel, view: ViewMode): [number, number][] {
    return Array.from({ length: 25 }, (_, n) => {
      seedRandom(n * 9 + 1);
      state.reset(level);
      state.galaxyMap.fill(0);
      state.galaxyMap[0] = 1;
      [state.warpArrivalColumn, state.warpArrivalRow] = CHOSEN;
      state.viewMode = view;
      engageHyperwarp(state);
      state.velocityLo = 235;
      while (state.warpState === 0x7F) loop.tick();
      return [(state.warpArrivalColumn - CHOSEN[0]) & 0x7F, (state.warpArrivalRow - CHOSEN[1]) & 0x7F];
    });
  }

  it.each([ViewMode.Aft, ViewMode.LongRangeScan, ViewMode.GalacticChart])('Novice missions arrive as chosen in view %i', view => {
    expect(offsets(MissionLevel.Novice, view)).toEqual(Array(25).fill([0, 0]));
  });

  it('is anywhere from the chart, and in any column from the aft view', () => {
    const fromChart = offsets(MissionLevel.Pilot, ViewMode.GalacticChart);
    expect(new Set(fromChart.map(([c]) => c >> 3)).size).toBeGreaterThan(7);
    for (const [columns, rows] of fromChart) expect((rows - columns) & 0x7F).toBe(6); // One random number
    const fromAft = offsets(MissionLevel.Pilot, ViewMode.Aft);
    expect(new Set(fromAft.map(([c]) => c >> 3)).size).toBeGreaterThan(7);
    expect(new Set(fromAft.map(([, r]) => r))).toEqual(new Set([4]));
  });

  it('is a sector too far north from the long range scan', () => {
    for (const [columns, rows] of offsets(MissionLevel.Pilot, ViewMode.LongRangeScan)) {
      expect(rows).toBe(128 - 16);
      expect(Math.min(columns, 128 - columns)).toBeLessThan(10);
    }
  });
});

it('fills the whole screen with the chart, markers included', () => {
  const { screen, pixel } = fakeScreen();
  new CompositeRenderer(screen, new DisplayOptions()).render(state);
  const [column, line] = markers()[0];
  expect(pixel(column, PF_Y_OFFSET + line)).not.toEqual(atariColorToRGB(0x90));
});
