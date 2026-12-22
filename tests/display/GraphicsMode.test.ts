import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { CompositeRenderer } from '../../src/display/CompositeRenderer';
import { loadGraphicsMode, saveGraphicsMode } from '../../src/display/GraphicsMode';
import { DisplayOptions } from '../../src/display/DisplayOptions';
import { ModernRenderer } from '../../src/display/modern/ModernRenderer';
import { Motion } from '../../src/display/modern/Motion';
import { Renderer } from '../../src/display/Renderer';
import { ScreenGeometry } from '../../src/display/ScreenGeometry';
import { fireTorpedo } from '../../src/game/Combat';
import { setSpeed } from '../../src/game/Controls';
import { engageHyperwarp } from '../../src/game/Hyperwarp';
import { InputState } from '../../src/input/InputState';
import { helpGroups } from '../../src/input/KeyBindings';
import { KeyboardInput } from '../../src/input/KeyboardInput';
import { seedRandom, randomByte } from '../../src/math/FixedPoint';
import { GameCommand, ViewMode } from '../../src/types';
import { RecordingCanvas, stubPage } from '../helpers/RecordingCanvas';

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

describe('the V key', () => {
  function press(...events: object[]): GameCommand[] {
    const target = new EventTarget();
    vi.stubGlobal('window', target);
    const keyboard = new KeyboardInput();
    for (const e of events) target.dispatchEvent(Object.assign(new Event('keydown'), { repeat: false }, e));
    const input = new InputState();
    keyboard.poll(input);
    return [...input.commands];
  }

  it('does not swallow another key of the same step, and leaves Ctrl+V to the browser', () => {
    expect(press({ code: 'KeyV' })).toEqual([GameCommand.ToggleGraphics]);
    expect(press({ code: 'KeyS' }, { code: 'KeyV' }, { code: 'KeyH' }))
      .toEqual([GameCommand.Shields, GameCommand.ToggleGraphics, GameCommand.Hyperwarp]);
    expect(press({ code: 'KeyV', ctrlKey: true })).toEqual([]);
    expect(press({ code: 'KeyV', repeat: true })).toEqual([]);
  });

  it('is in the help of every screen', () => {
    for (const screen of ['title', 'mission', 'end'] as const) {
      expect(helpGroups(screen, false).flatMap(g => g.lines)).toContainEqual({ keyLabel: 'V', action: 'GRAPHICS' });
    }
  });
});

describe('drawing', () => {
  let page: RecordingCanvas;
  let screen: ScreenGeometry;

  beforeEach(() => {
    ({ page } = stubPage({ innerWidth: 700, innerHeight: 448 }));
    screen = new ScreenGeometry(page as unknown as HTMLCanvasElement);
  });

  /** Play 2,000 steps of a mission, drawing with the renderer that `pick` chooses for each step */
  function play(pick: (step: number) => 'classic' | 'modern'): { state: GameState; random: number } {
    seedRandom(99);
    const state = new GameState();
    const loop = new GameLoop(state);
    const motion = new Motion();
    const classic = new CompositeRenderer(screen, new DisplayOptions());
    const renderers: Record<string, Renderer> = { classic, modern: new ModernRenderer(screen, classic, motion, new DisplayOptions()) };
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
      if (n % 5 === 0) renderers[pick(n)].render(state, (n * 0.37) % 1, n);
    }
    return { state, random: randomByte() };
  }

  it('leaves the game alone: the same 2,000 steps end the same in both modes and when switching', () => {
    const classic = play(() => 'classic');
    const modern = play(() => 'modern');
    const both = play(n => (Math.floor(n / 71) % 2 ? 'modern' : 'classic'));
    expect(page.context.marks.length).toBeGreaterThan(5000);
    expect(modern).toEqual(classic);
    expect(both).toEqual(classic);
  });
});
