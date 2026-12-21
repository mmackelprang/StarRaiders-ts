import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { CompositeRenderer } from '../../src/display/CompositeRenderer';
import { loadGraphicsMode, saveGraphicsMode } from '../../src/display/GraphicsMode';
import { ModernRenderer } from '../../src/display/modern/ModernRenderer';
import { Motion } from '../../src/display/modern/Motion';
import { Renderer } from '../../src/display/Renderer';
import { ScreenGeometry } from '../../src/display/ScreenGeometry';
import { fireTorpedo } from '../../src/game/Combat';
import { setSpeed } from '../../src/game/Controls';
import { engageHyperwarp } from '../../src/game/Hyperwarp';
import { InputState } from '../../src/input/InputState';
import { KeyboardInput } from '../../src/input/KeyboardInput';
import { seedRandom, randomByte } from '../../src/math/FixedPoint';
import { GameCommand, ViewMode } from '../../src/types';

afterEach(() => vi.unstubAllGlobals());

describe('saved graphics mode', () => {
  it('is classic on the first visit, and remembers the choice', () => {
    const saved = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
    });
    expect(loadGraphicsMode()).toBe('classic');
    saveGraphicsMode('modern');
    expect(loadGraphicsMode()).toBe('modern');
    saveGraphicsMode('classic');
    expect(loadGraphicsMode()).toBe('classic');
  });

  it('is classic when the saved value is unknown', () => {
    vi.stubGlobal('localStorage', { getItem: () => 'vector' });
    expect(loadGraphicsMode()).toBe('classic');
  });

  it('never throws when storage is blocked or missing', () => {
    const blocked = () => { throw new Error('SecurityError'); };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    expect(loadGraphicsMode()).toBe('classic');
    expect(() => saveGraphicsMode('modern')).not.toThrow();
    vi.stubGlobal('localStorage', undefined);
    expect(loadGraphicsMode()).toBe('classic');
    expect(() => saveGraphicsMode('modern')).not.toThrow();
  });
});

it('the V key asks for the other graphics mode once per press', () => {
  const listeners = new Map<string, (e: unknown) => void>();
  const target = { addEventListener: (type: string, listener: (e: unknown) => void) => listeners.set(type, listener) };
  vi.stubGlobal('window', target);
  vi.stubGlobal('document', target);
  const keyboard = new KeyboardInput();
  const input = new InputState();
  listeners.get('keydown')!({ code: 'KeyV', repeat: false, preventDefault() {} });
  keyboard.poll(input);
  expect(input.command).toBe(GameCommand.ToggleGraphics);
  input.resetFrame();
  keyboard.poll(input);
  expect(input.command).toBe(GameCommand.None);
});

describe('drawing', () => {
  let screen: ScreenGeometry;
  let drawn = 0;

  beforeEach(() => {
    drawn = 0;
    const context = (): unknown => new Proxy({} as Record<string, unknown>, {
      get: (target, name: string) => {
        if (name in target) return target[name];
        if (name === 'createImageData') return (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
        if (name.endsWith('Gradient')) return (...numbers: number[]) => {
          if (!numbers.every(Number.isFinite)) throw new Error(`${name}(${numbers})`);
          return { addColorStop: (stop: number) => { if (!(stop >= 0 && stop <= 1)) throw new Error(`stop ${stop}`); } };
        };
        return (...values: unknown[]) => {
          drawn++;
          if (values.some(v => typeof v === 'number' && !Number.isFinite(v))) throw new Error(`${name}(${values})`);
          if (name === 'arc' && (values[2] as number) < 0) throw new Error('negative radius');
        };
      },
    });
    vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} quadraticCurveTo() {} closePath() {} });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: context }) });
    screen = { ctx: context(), pageCtx: context(), pixelsPerLine: 3, showBuffer() {}, resize() {} } as unknown as ScreenGeometry;
  });

  /** Play 2,000 steps of a mission, drawing with the renderer that `pick` chooses for each step */
  function play(pick: (step: number) => 'classic' | 'modern'): { state: GameState; random: number } {
    seedRandom(99);
    const state = new GameState();
    const loop = new GameLoop(state);
    const motion = new Motion();
    const classic = new CompositeRenderer(screen);
    const renderers: Record<string, Renderer> = { classic, modern: new ModernRenderer(screen, classic, motion) };
    state.galaxyMap[state.currentSector] = 3;
    motion.capture(state);
    for (let n = 0; n < 2000; n++) {
      if (n === 10) setSpeed(state, 6);
      if (n % 300 === 250) {
        state.viewMode = [ViewMode.Aft, ViewMode.LongRangeScan, ViewMode.GalacticChart, ViewMode.Front][Math.floor(n / 300) % 4];
        state.initStars();
      }
      if (n % 23 === 0) fireTorpedo(state);
      if (n === 1250) engageHyperwarp(state);
      if (n === 400 || n === 420) state.isPaused = !state.isPaused;
      if (n % 90 < 40) loop.rotateField(n % 180 < 90 ? 1 : -1, n % 270 < 90 ? 1 : 0);
      loop.tick();
      motion.capture(state);
      if (n % 5 === 0) renderers[pick(n)].render(state, (n * 0.37) % 1);
    }
    return { state, random: randomByte() };
  }

  it('leaves the game alone: the same 2,000 steps end the same in both modes and when switching', () => {
    const classic = play(() => 'classic');
    const modern = play(() => 'modern');
    const both = play(n => (Math.floor(n / 71) % 2 ? 'modern' : 'classic'));
    expect(drawn).toBeGreaterThan(10_000);
    expect(modern).toEqual(classic);
    expect(both).toEqual(classic);
  });
});
