import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { PANEL_Y_OFFSET, PF_LINES, PF_WIDTH, PF_Y_OFFSET, SCREEN_HEIGHT } from '../../src/constants';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { romCharBitmap } from '../../src/data/RomCharset';
import { atariColorToRGB } from '../../src/display/AtariPalette';
import { DisplayOptions } from '../../src/display/DisplayOptions';
import { GalacticChartRenderer } from '../../src/display/GalacticChartRenderer';
import { chartLayout, helpLayout, renderChartHelp, renderHelp } from '../../src/display/HelpRenderer';
import { controlShip } from '../../src/game/Commands';
import { GamepadInput } from '../../src/input/GamepadInput';
import { InputState } from '../../src/input/InputState';
import { chartHelp, helpGroups, HelpScreen } from '../../src/input/KeyBindings';
import { KeyboardInput } from '../../src/input/KeyboardInput';
import { GameCommand, ViewMode } from '../../src/types';

afterEach(() => vi.unstubAllGlobals());

/** What one frame of input reports after a key went down */
function pressKey(code: string, more: object = {}) {
  const target = new EventTarget();
  vi.stubGlobal('window', target);
  const keys = new KeyboardInput();
  target.dispatchEvent(Object.assign(new Event('keydown'), { code, repeat: false, ...more }));
  const input = new InputState();
  keys.poll(input);
  return input;
}

const IDLE = JSON.stringify(new InputState());
const SCREENS: HelpScreen[] = ['title', 'mission', 'end'];
const linesOn = (screen: HelpScreen, hasGamepad = false) => helpGroups(screen, hasGamepad).flatMap(g => g.lines);

/** Every key a keyboard has that the game could use */
const KEYBOARD_CODES = [
  ...Array.from({ length: 26 }, (_, i) => `Key${String.fromCharCode(65 + i)}`),
  ...Array.from({ length: 10 }, (_, i) => `Digit${i}`),
  ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`),
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter', 'Escape', 'Tab',
  'Backspace', 'Slash', 'Period', 'Comma', 'Minus', 'Equal', 'Semicolon', 'Quote',
];

/** Names under which a player may find a key */
function namesInHelp(code: string): string[] {
  if (code.startsWith('Digit')) return ['0-9'];
  if (code.startsWith('Arrow')) return ['ARROWS', code.slice(5).toUpperCase()];
  if (code === 'Escape') return ['ESC'];
  if (code === 'Slash') return ['?'];
  return [code.replace('Key', '').toUpperCase()];
}

/** Single key names in some lines of the help */
const keyNames = (lines: { keyLabel: string }[]) => lines.flatMap(l => l.keyLabel.split(' '))
  .flatMap(name => (name === 'IJKN' ? [...name] : [name]));

/** Keys that the input classes know */
const WORKING = KEYBOARD_CODES.filter(code => {
  const input = pressKey(code);
  return JSON.stringify(input) !== IDLE && !input.commands.includes(GameCommand.Unknown);
});

describe('help content', () => {
  it('lists every working key somewhere, and no other', () => {
    const listed = SCREENS.flatMap(s => keyNames(linesOn(s)));
    for (const code of WORKING) expect(namesInHelp(code).some(n => listed.includes(n)), code).toBe(true);
    const known = WORKING.flatMap(namesInHelp);
    for (const name of listed) expect(known, name).toContain(name);
  });

  it('lists every key of a mission there, but not the one that starts it', () => {
    const listed = keyNames(linesOn('mission'));
    for (const code of WORKING) {
      expect(namesInHelp(code).some(n => listed.includes(n)), code).toBe(code !== 'Enter');
    }
    expect(linesOn('mission')).toContainEqual({ keyLabel: 'S', action: 'SHIELDS' });
    expect(pressKey('KeyS').commands).toEqual([GameCommand.Shields]);
  });

  it('teaches a new player on the title screen: starting first, then all keys of a mission', () => {
    expect(helpGroups('title', false)[0]).toEqual({ name: 'START', lines: [
      { keyLabel: 'LEFT RIGHT J K', action: 'LEVEL' },
      { keyLabel: 'SPACE ENTER', action: 'START' },
      { keyLabel: 'V', action: 'GRAPHICS' },
      { keyLabel: 'F1 ?', action: 'CLOSE' },
    ] });
    for (const hasGamepad of [false, true]) {
      const shown = linesOn('title', hasGamepad);
      for (const line of linesOn('mission', hasGamepad)) expect(shown).toContainEqual(line);
      const texts = helpLayout('title', hasGamepad).map(t => t.text);
      for (const name of ['LONG RANGE SCAN', 'ATTACK COMPUTER', 'TRACKING COMPUTER', 'HYPERWARP']) {
        expect(texts).toContain(name);
      }
    }
  });

  it('lists only what works on the end screen', () => {
    expect(linesOn('end')).toEqual([
      { keyLabel: 'SPACE', action: 'CONTINUE' },
      { keyLabel: 'V', action: 'GRAPHICS' },
      { keyLabel: 'F1 ?', action: 'CLOSE' },
    ]);
  });

  it('lists the gamepad controls only while a gamepad is connected', () => {
    const gamepad = new GamepadInput();
    const poll = (pressed: number) => {
      const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: i === pressed }));
      vi.stubGlobal('navigator', { getGamepads: () => [{ axes: [0, 0], buttons }] });
      const input = new InputState();
      gamepad.poll(input);
      return input;
    };
    const working = Array.from({ length: 17 }, (_, i) => i).filter(i => JSON.stringify(poll(i)) !== IDLE);
    expect(working).toEqual([0, 1, 12, 13, 14, 15]);
    expect(gamepad.isConnected).toBe(true);
    vi.stubGlobal('navigator', { getGamepads: () => [null] });
    gamepad.poll(new InputState());
    expect(gamepad.isConnected).toBe(false);

    expect(helpGroups('mission', true).find(g => g.name === 'GAMEPAD')?.lines).toEqual([
      { keyLabel: 'STICK D-PAD', action: 'STEER' },
      { keyLabel: 'A B', action: 'FIRE' },
    ]);
    for (const screen of SCREENS) {
      expect(helpGroups(screen, true).some(g => g.name === 'GAMEPAD'), screen).toBe(true);
      expect(helpGroups(screen, false).some(g => g.name === 'GAMEPAD'), screen).toBe(false);
    }
  });
});

describe('help keys', () => {
  it('are F1 and the key that types ?, wherever it is', () => {
    expect(pressKey('F1').commands).toEqual([GameCommand.ToggleHelp]);
    expect(pressKey('Slash', { key: '?' }).commands).toEqual([GameCommand.ToggleHelp]);
    expect(pressKey('Minus', { key: '?' }).commands).toEqual([GameCommand.ToggleHelp]); // German keyboard
  });

  it('leave browser shortcuts alone', () => {
    for (const modifier of ['ctrlKey', 'altKey', 'metaKey']) {
      expect(pressKey('KeyR', { [modifier]: true }).commands, modifier).toEqual([]);
      expect(pressKey('KeyC', { [modifier]: true }).commands, modifier).toEqual([]);
    }
  });

  it('change no game state, while playing and while paused', () => {
    for (const isPaused of [false, true]) {
      const state = new GameState();
      state.reset();
      state.isPaused = isPaused;
      const before = JSON.stringify(state);
      const options = new DisplayOptions();
      const input = Object.assign(new InputState(), { commands: [GameCommand.ToggleHelp] });
      options.handle(input.commands);
      controlShip(state, new GameLoop(state), input);
      expect(options.isHelpOpen).toBe(true);
      expect(JSON.stringify(state)).toBe(before);
      options.handle([GameCommand.ToggleHelp]);
      expect(options.isHelpOpen).toBe(false);
    }
  });
});

describe('help panel', () => {
  let image: ImageData;

  beforeEach(() => { image = picture([0, 0, 0]); });

  function picture([r, g, b]: number[]): ImageData {
    const data = new Uint8ClampedArray(PF_WIDTH * SCREEN_HEIGHT * 4);
    for (let i = 0; i < data.length; i += 4) data.set([r, g, b, 255], i);
    return { width: PF_WIDTH, height: SCREEN_HEIGHT, data } as unknown as ImageData;
  }

  const pixel = (img: ImageData, col: number, line: number) =>
    Array.from(img.data.slice((line * PF_WIDTH + col) * 4, (line * PF_WIDTH + col) * 4 + 3));

  function luminance(rgb: number[]): number {
    const [r, g, b] = rgb.map(v => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const contrast = (a: number[], b: number[]) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  const ALL = SCREENS.flatMap((s): [HelpScreen, boolean][] => [[s, false], [s, true]]);

  it('fits between the title and status bars, in 20 columns, without overlaps', () => {
    for (const [screen, hasGamepad] of ALL) {
      const used = new Set<string>();
      for (const { text, column, line } of helpLayout(screen, hasGamepad)) {
        expect(line).toBeGreaterThanOrEqual(0);
        expect(line + 8).toBeLessThanOrEqual(PF_LINES);
        expect(column).toBeGreaterThanOrEqual(0);
        expect(column + text.length, text).toBeLessThanOrEqual(20);
        for (let c = column; c < column + text.length; c++) {
          expect(used.has(`${c},${line}`), text).toBe(false);
          used.add(`${c},${line}`);
        }
      }
    }
  });

  it('uses only characters that the ROM font has', () => {
    for (const char of ALL.flatMap(a => helpLayout(...a)).map(t => t.text).join('').replace(/ /g, '')) {
      expect(romCharBitmap(char.charCodeAt(0)).some(b => b !== 0), char).toBe(true);
    }
  });

  it('leaves the title and status bars uncovered', () => {
    for (const args of ALL) {
      image = picture([200, 200, 200]);
      renderHelp(image, ...args);
      for (let line = 0; line < SCREEN_HEIGHT; line++) {
        if (line >= PF_Y_OFFSET && line < PANEL_Y_OFFSET) continue;
        for (let col = 0; col < PF_WIDTH; col++) expect(pixel(image, col, line)).toEqual([200, 200, 200]);
      }
    }
  });

  it('does not touch the middle of the view during a mission', () => {
    const scene = picture([200, 200, 200]);
    renderHelp(scene, 'mission', true);
    const middle = PF_Y_OFFSET + PF_LINES / 2;
    for (let line = middle - 26; line < middle + 26; line++) {
      for (let col = 0; col < PF_WIDTH; col++) expect(pixel(scene, col, line)).toEqual([200, 200, 200]);
    }
  });

  it('lets a moving object show through wherever there is no letter', () => {
    renderHelp(image, 'mission', true);
    const SIZE = 8;
    const grey = [0x8A, 0x8A, 0x8A]; // A Zylon ship at medium distance
    for (let top = PF_Y_OFFSET; top + SIZE <= PANEL_Y_OFFSET; top += SIZE) {
      for (let left = 0; left + SIZE <= PF_WIDTH; left += SIZE) {
        const scene = picture([0, 0, 0]);
        for (let y = 0; y < SIZE; y++) {
          for (let x = 0; x < SIZE; x++) scene.data.set(grey, ((top + y) * PF_WIDTH + left + x) * 4);
        }
        renderHelp(scene, 'mission', true);
        let visible = 0;
        for (let y = 0; y < SIZE; y++) {
          for (let x = 0; x < SIZE; x++) {
            const [now, empty] = [pixel(scene, left + x, top + y), pixel(image, left + x, top + y)];
            if (contrast(now, empty) >= 1.8) visible++;
          }
        }
        expect(visible, `object at ${left},${top}`).toBeGreaterThanOrEqual(SIZE * SIZE * 0.4);
      }
    }
  });

  it('stays readable over any background', () => {
    // Pure white is worse than anything the game shows, and gets the minimum for large letters
    const backgrounds: [number[], number][] = [[[255, 255, 255], 3],
      ...[0, 0xA0, 0x42, 0x52, 0x24, 0x90].map((c): [number[], number] => [atariColorToRGB(c), 4.5])];
    for (const [background, minimum] of backgrounds) {
      const scene = picture(background);
      renderHelp(scene, 'mission', true);
      const behind = pixel(scene, 0, PF_Y_OFFSET + 1); // Just above the first letter
      if (background.some(v => v > 0)) expect(behind).not.toEqual(background);
      for (const { color, text } of helpLayout('mission', true)) {
        expect(contrast(color, behind), `${text} on ${background}`).toBeGreaterThanOrEqual(minimum);
      }
    }
  });

  it('is solid on the title and end screens', () => {
    for (const screen of ['title', 'end'] as const) {
      const [dark, bright] = [picture([0, 0, 0]), picture([255, 255, 255])];
      renderHelp(dark, screen, false);
      renderHelp(bright, screen, false);
      const space = (img: ImageData) => img.data.slice(PF_Y_OFFSET * PF_WIDTH * 4, PANEL_Y_OFFSET * PF_WIDTH * 4);
      expect(space(bright)).toEqual(space(dark));
    }
  });

  describe('on the Galactic Chart', () => {
    const PADS = [false, true];
    /** Markers in the middle of these sectors */
    function chart(ship: number, target: number, map: (sector: number) => number = () => 0): GameState {
      const state = new GameState();
      state.reset();
      state.viewMode = ViewMode.GalacticChart;
      state.chartMap.forEach((_, sector) => { state.chartMap[sector] = map(sector); });
      [state.warpDepartureColumn, state.warpDepartureRow] = [(ship & 15) * 8 + 3, (ship >> 4) * 16 + 7];
      [state.warpArrivalColumn, state.warpArrivalRow] = [(target & 15) * 8 + 3, (target >> 4) * 16 + 7];
      return state;
    }
    /** Sectors behind the help, and texts in them */
    function covered(state: GameState, hasGamepad: boolean) {
      return chartLayout(state, hasGamepad).filter(t => t.line >= 14 && t.line < 144).flatMap(t =>
        [...t.text].map((_, i) => ({ row: (t.line - 16) >> 4, column: t.column + i - 2 })));
    }
    const CORNERS = [0, 15, 112, 127];

    it('lists every key that does something there, and says what', () => {
      const listed = keyNames(chartHelp(false));
      // G shows the chart, which is there already. Enter only starts a mission
      for (const code of WORKING) {
        expect(namesInHelp(code).some(n => listed.includes(n)), code).toBe(!['Enter', 'KeyG'].includes(code));
      }
      expect(chartHelp(false)).toContainEqual({ keyLabel: 'ARROWS IJKN', action: 'AIM' });
      expect(chartHelp(true)).toContainEqual({ keyLabel: 'ARROWS IJKN PAD', action: 'AIM' });
      expect(chartHelp(true)).toContainEqual({ keyLabel: 'SPACE A B', action: 'FIRE' });
      for (const pad of PADS) {
        const texts = chartLayout(chart(0, 0), pad).map(t => t.text);
        expect(texts).toEqual(expect.arrayContaining(chartHelp(pad).flatMap(l => [l.keyLabel, l.action])));
        expect(texts).toHaveLength(2 * chartHelp(pad).length);
      }
    });

    it('covers no more than two short pieces of the grid at any place of the markers, never in the row or column of a marker', () => {
      for (let ship = 0; ship < 128; ship++) {
        for (let target = 0; target < 128; target++) {
          const state = chart(ship, target);
          const cells = covered(state, true);
          expect(new Set(cells.map(c => `${c.row},${c.column}`)).size).toBeLessThanOrEqual(14);
          if (chartLayout(state, true).length !== 2 * chartHelp(true).length) expect.fail(`missing: ${ship}, ${target}`);
          for (const marker of [ship, target]) {
            const hit = cells.some(c => c.row === marker >> 4 || c.column === (marker & 15));
            if (hit) expect.fail(`ship ${ship}, target ${target}`);
          }
        }
      }
    });

    it('rather covers empty sectors', () => {
      // Everything is occupied but two gaps of six sectors
      const isEmpty = (s: number) => (s >= 82 && s < 88) || (s >= 100 && s < 107);
      const state = chart(0, 0, s => (isEmpty(s) ? 0 : 3));
      for (const { row, column } of covered(state, false)) {
        if (column >= 0 && column < 16) expect(isEmpty(row * 16 + column), `${row},${column}`).toBe(true);
      }
    });

    it('fits, without overlaps and with nothing cut off', () => {
      for (const pad of PADS) {
        for (const ship of [...CORNERS, 72, 68, 75]) for (const target of [...CORNERS, 72, 68, 75, 59]) {
          const used: { left: number; right: number; line: number }[] = [];
          for (const { text, column, line } of chartLayout(chart(ship, target), pad)) {
            // The last of its eight lines is empty in every letter
            expect(line).toBeGreaterThanOrEqual(0);
            expect(line + 8).toBeLessThanOrEqual(SCREEN_HEIGHT - PF_Y_OFFSET);
            expect(column).toBeGreaterThanOrEqual(0);
            expect(column + text.length, text).toBeLessThanOrEqual(20);
            const box = { left: column, right: column + text.length, line };
            for (const o of used) {
              const isApart = Math.abs(o.line - line) >= 8 || o.right < box.left || box.right < o.left;
              expect(isApart, `${text} ${line}`).toBe(true);
            }
            used.push(box);
          }
        }
      }
    });

    it('changes no pixel of the values, the title bar, and the rows and columns of both markers', () => {
      for (const pad of PADS) {
        for (const ship of [...CORNERS, 68]) for (const target of [...CORNERS, 75]) {
          const state = chart(ship, target, s => s % 5);
          const [plain, helped] = [picture([0, 0, 0]), picture([0, 0, 0])];
          for (const img of [plain, helped]) new GalacticChartRenderer().render(state, img, PF_Y_OFFSET);
          renderChartHelp(helped, state, pad);
          const isFree = (col: number, line: number) => {
            const [column, y] = [(col >> 3) - 2, line - PF_Y_OFFSET - 16];
            if (y < -2) return line < PF_Y_OFFSET;
            if (y >= 128) return y >= 144 && y < 168;
            return y < 0 || [ship, target].some(m => column === (m & 15) || y >> 4 === m >> 4);
          };
          let changed = 0;
          for (let line = 0; line < SCREEN_HEIGHT; line++) for (let col = 0; col < PF_WIDTH; col++) {
            const i = (line * PF_WIDTH + col) * 4;
            const isSame = [0, 1, 2].every(c => plain.data[i + c] === helped.data[i + c]);
            if (!isSame && isFree(col, line)) expect.fail(`${ship} ${target}: ${col},${line}`);
            if (!isSame) changed++;
          }
          expect(changed).toBeGreaterThan(1000);
        }
      }
    });

    it('can be read on every colour of the chart, which shows through', () => {
      const lines = atariColorToRGB(0xA6);
      for (const background of [0x90, 0x44, 0x26]) {
        const scene = picture(atariColorToRGB(background));
        const before = pixel(scene, 0, PF_Y_OFFSET + 1);
        renderChartHelp(scene, chart(0, 15), true);
        const behind = pixel(scene, 0, PF_Y_OFFSET + 1); // Above the first letter
        expect(behind).not.toEqual(before);
        expect(behind).not.toEqual([0, 0, 0]);
        for (const { color, text } of chartLayout(chart(0, 15), true)) {
          expect(contrast(color, behind), `${text} on ${background}`).toBeGreaterThanOrEqual(4.5);
          expect(contrast(color, lines.map(v => v * 0.45)), text).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  });
});
