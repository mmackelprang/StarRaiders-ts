import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { PANEL_Y_OFFSET, PF_LINES, PF_WIDTH, PF_Y_OFFSET, SCREEN_HEIGHT } from '../../src/constants';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { romCharBitmap } from '../../src/data/RomCharset';
import { atariColorToRGB } from '../../src/display/AtariPalette';
import { CompositeRenderer } from '../../src/display/CompositeRenderer';
import { DisplayOptions } from '../../src/display/DisplayOptions';
import { GalacticChartRenderer } from '../../src/display/GalacticChartRenderer';
import { ChartHelp, helpLayout, HelpText, renderHelp } from '../../src/display/HelpRenderer';
import { ScreenGeometry } from '../../src/display/ScreenGeometry';
import { controlShip } from '../../src/game/Commands';
import { GamepadInput } from '../../src/input/GamepadInput';
import { InputState } from '../../src/input/InputState';
import { chartHelp, helpGroups, HelpScreen } from '../../src/input/KeyBindings';
import { KeyboardInput } from '../../src/input/KeyboardInput';
import { GameCommand, ViewMode } from '../../src/types';
import { RecordingCanvas, stubPage } from '../helpers/RecordingCanvas';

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
      for (const name of ['LONG RANGE SCAN', 'ATTACK COMPUTER', 'VIEW TRACKS TARGET', 'HYPERWARP']) {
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
      { keyLabel: 'PAD A B', action: 'FIRE' },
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

  it('says that A and B are buttons of the gamepad wherever the A key is listed near', () => {
    const labels = [...helpLayout('mission', true), ...helpLayout('end', true), ...new ChartHelp().layout(new GameState(), true)].map(t => t.text);
    expect(labels.filter(l => /\bA B$/.test(l))).toEqual(['PAD A B', 'PAD A B', 'SPACE PAD A B']);
  });

  describe('on the Galactic Chart', () => {
    const PADS = [false, true];
    const chartLayout = (state: GameState, pad: boolean) => new ChartHelp().layout(state, pad);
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
    function covered(state: GameState, hasGamepad: boolean, texts = chartLayout(state, hasGamepad)) {
      return texts.filter(t => t.line >= 14 && t.line < 144).flatMap(t =>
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
      expect(chartHelp(true)).toContainEqual({ keyLabel: 'SPACE PAD A B', action: 'FIRE' });
      for (const pad of PADS) {
        const texts = chartLayout(chart(0, 0), pad).map(t => t.text);
        expect(texts).toEqual(expect.arrayContaining(chartHelp(pad).flatMap(l => [l.keyLabel, l.action])));
        expect(texts).toHaveLength(2 * chartHelp(pad).length);
      }
    });

    it('covers no more than a few short pieces of the grid at any place of the markers, never in their rows or columns, nor right beside them', () => {
      const state = chart(0, 0);
      const count = 2 * chartHelp(true).length;
      const problems: string[] = [];
      for (let ship = 0; ship < 128; ship++) {
        for (let target = 0; target < 128; target++) {
          [state.warpDepartureColumn, state.warpDepartureRow] = [(ship & 15) * 8 + 3, (ship >> 4) * 16 + 7];
          [state.warpArrivalColumn, state.warpArrivalRow] = [(target & 15) * 8 + 3, (target >> 4) * 16 + 7];
          const texts = chartLayout(state, true);
          const cells = new Set<number>();
          for (const { text, column: left, line } of texts) {
            if (line < 16 || line >= 144) continue;
            const row = (line - 16) >> 4;
            for (let column = left - 2; column < left - 2 + text.length; column++) {
              cells.add(row * 32 + column);
              for (const marker of [ship, target]) {
                const [rows, columns] = [Math.abs(row - (marker >> 4)), Math.abs(column - (marker & 15))];
                if (rows === 0 || columns === 0 || (rows === 1 && columns === 1)) problems.push(`${ship}, ${target}`);
              }
            }
          }
          if (cells.size > 17 || texts.length !== count) problems.push(`${ship}, ${target}: ${cells.size} sectors, ${texts.length} texts`);
        }
      }
      expect(problems).toEqual([]);
    });

    it('rather covers empty sectors', () => {
      // Everything is occupied but two gaps of six sectors
      const isEmpty = (s: number) => (s >= 82 && s < 88) || (s >= 100 && s < 107);
      const state = chart(0, 12, s => (isEmpty(s) ? 0 : 3));
      for (const { row, column } of covered(state, false)) {
        if (column >= 0 && column < 16) expect(isEmpty(row * 16 + column), `${row},${column}`).toBe(true);
      }
    });

    it('rather covers Zylons than a starbase', () => {
      // Starbases where a block would cover the fewest sectors, and Zylons everywhere else
      const state = chart(5, 5, s => ([1, 14].includes(s & 15) ? 0x85 : 3));
      for (const base of [5, 0x85]) {
        state.chartMap.forEach((v, s) => { if (v >= 5) state.chartMap[s] = base; });
        const contents = covered(state, false).filter(c => c.column >= 0 && c.column < 16).map(c => state.chartMap[c.row * 16 + c.column]);
        expect(contents.length).toBeGreaterThan(0);
        expect(contents).not.toContain(base);
      }
    });

    it('leaves a dot alone that touches the sector row above', () => {
      for (let row = 0; row < 8; row++) {
        for (const column of [3, 7, 67, 127]) {
          const state = chart(127, 0);
          [state.warpArrivalColumn, state.warpArrivalRow] = [column, row * 16];
          const [plain, helped] = [picture([0, 0, 0]), picture([0, 0, 0])];
          for (const img of [plain, helped]) new GalacticChartRenderer().render(state, img, PF_Y_OFFSET);
          new ChartHelp().render(helped, state, false);
          for (const line of [-1, 0]) for (const col of [0, 1]) {
            const at = [16 + column + col, PF_Y_OFFSET + 16 + row * 16 + line] as const;
            expect(pixel(helped, ...at), `${column}, ${row}`).toEqual(pixel(plain, ...at));
          }
        }
      }
    });

    /**
     * True if a block could stand where the target cannot be within half a second: two rows and three columns
     * away, over the edges of the chart too. A marker moves every other frame, 15 steps in this time
     */
    function hasSafePlace(state: GameState, places: Map<string, { column: number; line: number }>, key: string): boolean {
      const [width, others] = 'HL'.includes(key) ? [6, ['P', 'ESC']] : [7, ['H']];
      const apart = (a: number, b: number, size: number) => Math.min((a - b + size) % size, (b - a + size) % size);
      const [shipColumn, shipRow] = [state.warpDepartureColumn >> 3, state.warpDepartureRow >> 4];
      const [column, row] = [state.warpArrivalColumn >> 3, state.warpArrivalRow >> 4];
      for (let r = 0; r < 8; r++) {
        if (r === shipRow || apart(r, row, 8) < 2 || others.some(o => (places.get(o)!.line - 16) >> 4 === r)) continue;
        for (let left = -2; left + width <= 18; left++) {
          const columns = Array.from({ length: width }, (_, i) => left + i).filter(c => c >= 0 && c < 16);
          const isFree = columns.every(c => c !== shipColumn && apart(c, column, 16) > 2 &&
            !(Math.abs(c - shipColumn) <= 1 && Math.abs(r - shipRow) <= 1));
          if (isFree) return true;
        }
      }
      return false;
    }

    /** Steer the target one step at a time. Returns every move of a key in the grid, and when */
    function steer(state: GameState, help: ChartHelp, steps: [number, number][]) {
      const placesOf = () => new Map(help.layout(state, false).filter(t => t.line >= 16 && t.line < 144)
        .map(t => [t.text, t]));
      const moves: { key: string; step: number; hadSafePlace: boolean }[] = [];
      let before = placesOf();
      steps.forEach(([x, y], step) => {
        state.warpArrivalColumn = (state.warpArrivalColumn + x) & 0x7F;
        state.warpArrivalRow = (state.warpArrivalRow + y) & 0x7F;
        const after = placesOf();
        const [dotColumn, dotRow] = [(state.warpArrivalColumn >> 3) + 2, state.warpArrivalRow];
        for (const { text, column, line } of after.values()) {
          const isHidden = (line - 16) >> 4 === dotRow >> 4 || (dotColumn >= column && dotColumn < column + text.length);
          if (isHidden) expect.fail(`${text} covers the row or column of ${dotColumn},${dotRow}`);
        }
        for (const [key, was] of before) {
          if (!['H', 'L', 'P', 'ESC'].includes(key)) continue; // What they do moves with them
          const now = after.get(key)!;
          if (now.column === was.column && now.line === was.line) continue;
          moves.push({ key, step, hadSafePlace: hasSafePlace(state, after, key) });
          // The block of this key: H and L, or P and ESC, 6 and 7 wide, or one of them alone
          const row = (was.line - 16) >> 4;
          const isPushed = [dotRow >> 4, (dotRow - 1) >> 4].includes(row) || (dotColumn >= was.column && dotColumn < was.column + 7);
          expect(isPushed, `${key} at ${was.column},${row} moved for ${dotColumn},${dotRow}`).toBe(true);
        }
        before = after;
      });
      return moves;
    }
    const repeat = (count: number, step: [number, number]) => Array.from({ length: count }, () => step);

    it('moves a block only when a marker needs its place, and none twice within half a second if there is a better place', () => {
      const HALF_SECOND = 15; // A marker moves every other frame
      let moves = 0;
      for (const ship of [0, 15, 68, 72, 75, 112, 127]) {
        for (const start of [0, 37, 72, 127]) {
          for (const step of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1]] as [number, number][]) {
            const all = steer(chart(ship, start), new ChartHelp(), repeat(128, step));
            moves += all.length;
            for (const { key, step: when, hadSafePlace } of all) {
              if (!hadSafePlace) continue;
              const again = all.find(m => m.key === key && m.step > when && m.step - when < HALF_SECOND);
              expect(again, `${key}: ship ${ship}, from ${start} by ${step}, at ${when}`).toBeUndefined();
            }
          }
        }
      }
      expect(moves).toBeGreaterThan(50);
    });

    it('does not jump when the target goes back and forth over a border', () => {
      for (const [x, y] of [[1, 0], [0, 1]] as [number, number][]) {
        for (let start = 0; start < 128; start++) {
          const moves = steer(chart(72, start), new ChartHelp(), Array.from({ length: 10 }, (_, i) =>
            repeat(12, i % 2 ? [-x, -y] : [x, y])).flat());
          expect(moves.filter(m => m.key === 'H').length, `from ${start}`).toBeLessThanOrEqual(1);
        }
      }
    });

    it('gives way as soon as the dot touches its row: from line 0 of that row to line 0 of the next', () => {
      let tried = 0;
      for (const far of [0, 5, 10, 47, 75, 112, 127]) {
        const rowOf = (texts: HelpText[]) => (texts.find(t => t.text === 'H')!.line - 16) >> 4;
        for (const [line, isTouched] of [[-1, false], [0, true], [1, true], [15, true], [16, true], [17, false]] as const) {
          const [state, help] = [chart(72, far), new ChartHelp()];
          const texts = help.layout(state, false);
          const row = rowOf(texts);
          const covers = (column: number) => covered(state, false, texts).some(c => c.column === column);
          const column = Array.from({ length: 16 }, (_, c) => c).find(c => !covers(c))!; // Only the row counts
          [state.warpArrivalColumn, state.warpArrivalRow] = [column * 8 + 3, row * 16 + line];
          if (state.warpArrivalRow < 0 || state.warpArrivalRow > 127) continue;
          expect(rowOf(help.layout(state, false)) !== row, `row ${row}, line ${line}`).toBe(isTouched);
          tried++;
        }
      }
      expect(tried).toBeGreaterThan(30);
    });

    it('stays when the chart changes, and looks for the best places again after forget()', () => {
      const [state, help] = [chart(72, 75), new ChartHelp()];
      const first = help.layout(state, false);
      for (const { row, column } of covered(state, false, first)) if (column >= 0 && column < 16) state.chartMap[row * 16 + column] = 5;
      expect(help.layout(state, false)).toEqual(first);
      help.forget();
      const second = help.layout(state, false);
      expect(second).not.toEqual(first);
      expect(second).toEqual(chartLayout(state, false));
    });

    describe('in the classic renderer', () => {
      let renderer: CompositeRenderer;
      let options: DisplayOptions;
      let state: GameState;
      let created: RecordingCanvas[];
      const show = () => {
        renderer.render(state);
        return created.map(c => c.context).find(c => c.pixels.length > 0)!.pixels.join();
      };
      let page: RecordingCanvas;

      beforeEach(() => {
        ({ page, created } = stubPage({ innerWidth: 1100, innerHeight: 900 }));
        options = new DisplayOptions();
        renderer = new CompositeRenderer(new ScreenGeometry(page as unknown as HTMLCanvasElement), options);
        options.handle([GameCommand.ToggleHelp]);
        state = chart(72, 75);
        show();
      });

      /** Places of the keys, found by the help's own layout */
      const blocks = () => JSON.stringify((renderer as unknown as { chartHelp: { blocks: object[] } }).chartHelp.blocks);
      /** Make every place that is taken now the worst one */
      const spoil = () => {
        for (const { row, column } of covered(state, false)) if (column >= 0 && column < 16) state.chartMap[row * 16 + column] = 5;
      };
      const view = (mode: ViewMode) => { state.viewMode = mode; show(); };

      it.each<[string, () => void]>([
        ['closing and opening the help, even between two pictures', () => options.handle([GameCommand.ToggleHelp, GameCommand.ToggleHelp])],
        ['switching to modern graphics and back', () => options.handle([GameCommand.ToggleGraphics, GameCommand.ToggleGraphics])],
        ['another view', () => { view(ViewMode.Front); view(ViewMode.GalacticChart); }],
        ['a new mission', () => renderer.renderTitle({ level: 0, step: 0, graphics: 'classic', godMode: false })],
      ])('finds new places after %s', (_, leave) => {
        const before = blocks();
        spoil();
        show();
        expect(blocks()).toBe(before);
        leave();
        show();
        expect(blocks()).not.toBe(before);
      });

      it('keeps the places in a pause, and shows a gamepad at once', () => {
        const before = blocks();
        spoil();
        for (const isPaused of [true, false]) {
          state.isPaused = isPaused;
          show();
          expect(blocks()).toBe(before);
        }
        const without = show();
        options.hasGamepad = true;
        expect(show()).not.toBe(without);
        expect(blocks().startsWith(before.slice(0, -1))).toBe(true); // One key more, the others stay
        options.hasGamepad = false;
        expect(show()).toBe(without);
        expect(blocks()).toBe(before);
      });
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
          new ChartHelp().render(helped, state, pad);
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
        new ChartHelp().render(scene, chart(0, 15), true);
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
