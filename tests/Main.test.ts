import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { drawRomTextAt } from '../src/display/RomText';
import { helpLayout } from '../src/display/HelpRenderer';
import { PF_WIDTH, PF_Y_OFFSET, SCREEN_HEIGHT } from '../src/constants';
import { HelpScreen } from '../src/input/KeyBindings';
import { FakeAudioContext } from './helpers/Audio';
import { FakeContext } from './helpers/Screen';

/** Plays the whole program with keys, without a browser */
let win: EventTarget;
let doc: EventTarget & { hidden: boolean };
let contexts: FakeContext[];
let nextFrame: (now: number) => void;
let now: number;

beforeEach(async () => {
  vi.resetModules();
  contexts = [];
  now = 0;
  FakeAudioContext.last = null;
  const canvas = () => {
    const ctx = new FakeContext();
    contexts.push(ctx);
    return { style: {}, width: 0, height: 0, getContext: () => Object.assign(ctx, { canvas: {} }) };
  };
  win = Object.assign(new EventTarget(), { innerWidth: 1100, innerHeight: 900, devicePixelRatio: 1 });
  doc = Object.assign(new EventTarget(), { hidden: false, getElementById: canvas, createElement: canvas });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('navigator', { getGamepads: () => [null] });
  vi.stubGlobal('performance', { now: () => now });
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('requestAnimationFrame', (f: typeof nextFrame) => { nextFrame = f; return 1; });
  await import('../src/main');
  frames(2);
});

afterEach(() => vi.unstubAllGlobals());

function frames(count: number): void {
  for (let i = 0; i < count; i++) nextFrame(now += 17);
}

/** Press and release a key. The browser sends the event to the document and then to the window */
function press(code: string, key = ''): void {
  const event = (type: string) => Object.assign(new Event(type), { code, key, repeat: false });
  doc.dispatchEvent(event('keydown'));
  win.dispatchEvent(event('keydown'));
  frames(1);
  win.dispatchEvent(event('keyup'));
  frames(1);
}

/** True if the picture has all pixels of the help for a screen */
function showsHelp(screen: HelpScreen): boolean {
  const expected = { width: PF_WIDTH, height: SCREEN_HEIGHT, data: new Uint8ClampedArray(PF_WIDTH * SCREEN_HEIGHT * 4) };
  for (const { text, column, line, color } of helpLayout(screen, false)) {
    drawRomTextAt(text, expected as unknown as ImageData, column * 8, PF_Y_OFFSET + line, color);
  }
  const { pixels } = contexts[contexts.length - 1];
  return expected.data.every((v, i) => expected.data[i - (i % 4) + 3] === 0 || v === pixels[i]);
}

const showsAnyHelp = () => (['title', 'mission', 'end'] as const).some(showsHelp);
const heard = () => FakeAudioContext.last?.heard() ?? [];

describe('help in the running program', () => {
  it('opens and closes with both keys on every screen', () => {
    const toggle = (screen: HelpScreen) => {
      for (const [code, key] of [['F1', 'F1'], ['Slash', '?']]) {
        expect(showsHelp(screen), screen).toBe(false);
        press(code, key);
        expect(showsHelp(screen), screen).toBe(true);
        press(code, key);
      }
      expect(showsAnyHelp()).toBe(false);
    };
    toggle('title');
    press('Enter');
    for (const view of ['KeyF', 'KeyA', 'KeyL', 'KeyG']) {
      press(view);
      toggle('mission');
    }
    press('KeyP');
    toggle('mission');
    press('KeyP');
    press('Escape');
    toggle('end');
  });

  it('stays open when a mission starts, and is closed by its end and by the title screen', () => {
    press('F1');
    press('Enter');
    expect(showsHelp('mission')).toBe(true);
    press('Escape');
    expect(showsAnyHelp()).toBe(false);
    press('F1');
    expect(showsHelp('end')).toBe(true);
    frames(60);
    press('Space');
    expect(showsAnyHelp()).toBe(false);
    press('F1');
    expect(showsHelp('title')).toBe(true); // The title screen it is
  });
});

it('a mission starts at the level chosen on the title screen, with its chart', async () => {
  const { GameState } = await import('../src/core/GameState');
  const reset = vi.spyOn(GameState.prototype, 'reset');
  press('ArrowLeft'); // From Novice round to Commander
  press('Enter');
  const state = reset.mock.contexts[0] as InstanceType<typeof GameState>;
  expect(state.missionLevel).toBe(3);
  expect(state.galaxyMap.filter(content => content === 5)).toHaveLength(6);
  reset.mockRestore();
});

describe('sound in the running program', () => {
  const flyFast = () => {
    press('Enter');
    press('Digit9');
    frames(120);
    expect(heard().length).toBeGreaterThan(0);
  };

  it('plays the engines and the beep of a key', () => {
    press('Enter');
    press('Digit0');
    frames(60);
    expect(heard()).toEqual([]);
    press('KeyS');
    expect(heard().map(s => s.kind)).toEqual(['tone']);
    flyFast();
  });

  it('stops while the window is hidden', () => {
    flyFast();
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(heard()).toEqual([]);
    doc.hidden = false;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(heard().length).toBeGreaterThan(0);
  });

  it('stops on the way back to the title', () => {
    flyFast();
    press('Escape');
    frames(60); // The engines are still running down
    expect(heard().length).toBeGreaterThan(0);
    press('Space');
    expect(heard()).toEqual([]);
  });
});
