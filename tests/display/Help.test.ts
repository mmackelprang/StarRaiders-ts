import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { PANEL_Y_OFFSET, PF_WIDTH, PF_Y_OFFSET, SCREEN_HEIGHT } from '../../src/constants';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { romCharBitmap } from '../../src/data/RomCharset';
import { atariColorToRGB } from '../../src/display/AtariPalette';
import { DisplayOptions } from '../../src/display/DisplayOptions';
import { HELP_HEIGHT, helpRows, renderHelp } from '../../src/display/HelpRenderer';
import { controlShip } from '../../src/game/Commands';
import { GamepadInput } from '../../src/input/GamepadInput';
import { InputState } from '../../src/input/InputState';
import { HELP_GROUPS, KEY_BINDINGS } from '../../src/input/KeyBindings';
import { KeyboardInput } from '../../src/input/KeyboardInput';
import { GameCommand } from '../../src/types';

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
const allLines = HELP_GROUPS.flatMap(g => g.lines);

/** Every key a keyboard has that the game could use */
const KEYBOARD_CODES = [
  ...Array.from({ length: 26 }, (_, i) => `Key${String.fromCharCode(65 + i)}`),
  ...Array.from({ length: 10 }, (_, i) => `Digit${i}`),
  ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`),
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter', 'Escape', 'Tab',
  'Backspace', 'Slash', 'Period', 'Comma', 'Minus', 'Equal', 'Semicolon', 'Quote',
];

/** The name a player looks for in the help */
function nameInHelp(code: string): string {
  if (code.startsWith('Digit')) return '0-9';
  if (code.startsWith('Arrow')) return 'ARROWS';
  if (code === 'Escape') return 'ESC';
  if (code === 'Slash') return '?';
  return code.replace('Key', '').toUpperCase();
}

describe('help content', () => {
  it('has the groups in order', () => {
    expect(HELP_GROUPS.map(g => g.name)).toEqual(['FLIGHT', 'VIEWS', 'SYSTEMS', 'GAME', 'GAMEPAD']);
  });

  it('lists every key that works, and only those', () => {
    const working = KEYBOARD_CODES.filter(code => {
      const input = pressKey(code);
      const isUnfinished = input.commands.includes(GameCommand.ManualTarget); // Until stage 2B
      return JSON.stringify(input) !== IDLE && !input.commands.includes(GameCommand.Unknown) && !isUnfinished;
    });
    const listed = new Set(HELP_GROUPS.filter(g => g.name !== 'GAMEPAD')
      .flatMap(g => g.lines).flatMap(l => l.keyLabel.split(' '))
      .flatMap(name => (name === 'IJKN' ? [...name] : [name])));
    expect(new Set(working.map(nameInHelp))).toEqual(listed);
  });

  it('describes the command that the key gives', () => {
    for (const binding of KEY_BINDINGS.filter(b => b.isListed !== false)) {
      const line = allLines.find(l => l.keyLabel === binding.keyLabel && l.action === binding.action);
      expect(line, binding.action).toBeDefined();
    }
    expect(allLines.find(l => l.keyLabel === 'S')?.action).toBe('SHIELDS');
    expect(pressKey('KeyS').commands).toEqual([GameCommand.Shields]);
  });

  it('does not list M until it does something', () => {
    expect(allLines.some(l => l.keyLabel === 'M')).toBe(false);
  });

  it('lists the gamepad controls that work', () => {
    const poll = (pressed: number) => {
      const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: i === pressed }));
      vi.stubGlobal('navigator', { getGamepads: () => [{ axes: [0, 0], buttons }] });
      const input = new InputState();
      new GamepadInput().poll(input);
      return input;
    };
    const working = Array.from({ length: 17 }, (_, i) => i).filter(i => JSON.stringify(poll(i)) !== IDLE);
    expect(working).toEqual([0, 1, 12, 13, 14, 15]);
    expect(HELP_GROUPS[HELP_GROUPS.length - 1].lines).toEqual([
      { keyLabel: 'STICK D-PAD', action: 'STEER' },
      { keyLabel: 'A B', action: 'FIRE' },
    ]);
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

  it('fits between the title and status bars, in 20 columns', () => {
    expect(HELP_HEIGHT).toBeLessThanOrEqual(PANEL_Y_OFFSET - PF_Y_OFFSET);
    for (const { text } of helpRows()) expect(text.length, text).toBeLessThanOrEqual(20);
  });

  it('uses only characters that the ROM font has', () => {
    for (const char of helpRows().map(r => r.text).join('').replace(/ /g, '')) {
      expect(romCharBitmap(char.charCodeAt(0)).some(b => b !== 0), char).toBe(true);
    }
  });

  it('leaves the title and status bars uncovered', () => {
    renderHelp(image);
    for (let line = 0; line < SCREEN_HEIGHT; line++) {
      if (line >= PF_Y_OFFSET && line < PANEL_Y_OFFSET) continue;
      for (let col = 0; col < PF_WIDTH; col++) expect(pixel(image, col, line)).toEqual([0, 0, 0]);
    }
  });

  it('lets a moving object show through wherever there is no letter', () => {
    renderHelp(image);
    const SIZE = 8;
    const grey = [0x8A, 0x8A, 0x8A]; // A Zylon ship at medium distance
    for (let top = PF_Y_OFFSET; top + SIZE <= PANEL_Y_OFFSET; top += SIZE) {
      for (let left = 0; left + SIZE <= PF_WIDTH; left += SIZE) {
        const scene = picture([0, 0, 0]);
        for (let y = 0; y < SIZE; y++) {
          for (let x = 0; x < SIZE; x++) scene.data.set(grey, ((top + y) * PF_WIDTH + left + x) * 4);
        }
        renderHelp(scene);
        let visible = 0;
        for (let y = 0; y < SIZE; y++) {
          for (let x = 0; x < SIZE; x++) {
            const [now, empty] = [pixel(scene, left + x, top + y), pixel(image, left + x, top + y)];
            if (contrast(now, empty) >= 1.9) visible++;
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
      renderHelp(scene);
      const panel = pixel(scene, PF_WIDTH - 1, PF_Y_OFFSET + 1);
      const colors = new Map<string, number[]>();
      for (let line = PF_Y_OFFSET; line < PANEL_Y_OFFSET; line++) {
        for (let col = 0; col < PF_WIDTH; col++) {
          const p = pixel(scene, col, line);
          colors.set(p.join(), p);
        }
      }
      colors.delete(panel.join());
      expect(colors.size).toBe(3); // Headings, keys and actions
      for (const color of colors.values()) {
        expect(contrast(color, panel), `${color} on ${panel}`).toBeGreaterThanOrEqual(minimum);
      }
    }
  });
});
