import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { drawRomTextAt } from '../src/display/RomText';
import { helpLayout } from '../src/display/HelpRenderer';
import { TitleLineRenderer, titleText } from '../src/display/TitleLineRenderer';
import { PF_WIDTH, PF_Y_OFFSET, SCREEN_HEIGHT } from '../src/constants';
import { GameState } from '../src/core/GameState';
import { HelpScreen } from '../src/input/KeyBindings';
import { FakeAudioContext } from './helpers/Audio';
import { RecordingCanvas, stubPage } from './helpers/RecordingCanvas';

/** Plays the whole program with keys, without a browser */
let page: RecordingCanvas;
let created: RecordingCanvas[];
let win: EventTarget;
let doc: EventTarget & { hidden: boolean };
let nextFrame: (now: number) => void;
let now: number;
let saved: Map<string, string>;

const GRAPHICS_KEY = 'star-raiders-graphics';

beforeEach(async () => {
  now = 0;
  saved = new Map();
  FakeAudioContext.last = null;
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  });
  vi.stubGlobal('navigator', { getGamepads: () => [null] });
  vi.stubGlobal('performance', { now: () => now });
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('requestAnimationFrame', (f: typeof nextFrame) => { nextFrame = f; return 1; });
  await load();
});

/** Open the page */
async function load(): Promise<void> {
  vi.resetModules();
  ({ page, created, win, doc } = stubPage({ innerWidth: 1100, innerHeight: 900 }));
  await import('../src/main');
  frames(2);
}

afterEach(() => vi.unstubAllGlobals());

function frames(count: number, hertz = 60): void {
  for (let i = 0; i < count; i++) {
    page.context.marks = [];
    nextFrame(now += 1000 / hertz);
  }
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

/** The 160x224 picture. In modern graphics it has only the text */
const classicPicture = () => created.map(c => c.context).find(c => c.pixels.length > 0)!;

/** Text in the title bar, as pixels */
const titleBar = () => classicPicture().pixels.slice(0, PF_WIDTH * PF_Y_OFFSET * 4);

/** True if the picture has all pixels of the help for a screen */
function showsHelp(screen: HelpScreen): boolean {
  const expected = { width: PF_WIDTH, height: SCREEN_HEIGHT, data: new Uint8ClampedArray(PF_WIDTH * SCREEN_HEIGHT * 4) };
  for (const { text, column, line, color } of helpLayout(screen, false)) {
    drawRomTextAt(text, expected as unknown as ImageData, column * 8, PF_Y_OFFSET + line, color);
  }
  const { pixels } = classicPicture();
  return expected.data.every((v, i) => expected.data[i - (i % 4) + 3] === 0 || v === pixels[i]);
}

const showsAnyHelp = () => (['title', 'mission', 'end'] as const).some(showsHelp);
const heard = () => FakeAudioContext.last?.heard() ?? [];

describe.each(['classic', 'modern'])('help in the running program with %s graphics', mode => {
  beforeEach(async () => {
    saved.set(GRAPHICS_KEY, mode);
    await load();
  });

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

const dots = () => page.context.marks.filter(m => m.kind === 'dot');
const isModern = () => dots().length > 0;

describe('the V key in the running program', () => {
  it('switches in every state of the game, and is remembered on the next visit', async () => {
    const toggleTwice = () => {
      const before = isModern();
      press('KeyV');
      expect(isModern()).toBe(!before);
      press('KeyV');
      expect(isModern()).toBe(before);
    };
    press('Enter');
    expect(isModern()).toBe(false);
    toggleTwice();
    press('KeyA');
    toggleTwice();
    press('F1');
    toggleTwice();
    press('KeyP');
    toggleTwice();
    press('F1');
    toggleTwice();
    press('KeyP');
    press('KeyF');
    press('KeyH');
    frames(60);
    toggleTwice();
    press('KeyP');
    toggleTwice();
    press('KeyP');
    press('Escape');
    toggleTwice();
    press('F1');
    expect(showsHelp('end')).toBe(true);
    press('KeyV');
    expect(showsHelp('end')).toBe(true);

    await load();
    press('Enter');
    expect(isModern()).toBe(true);
  });

  it('switches on the title screen for the mission that follows', () => {
    press('KeyV');
    press('Enter');
    expect(isModern()).toBe(true);
  });
});

describe('modern graphics in the running program', () => {
  beforeEach(async () => {
    saved.set(GRAPHICS_KEY, 'modern');
    vi.spyOn(Date, 'now').mockReturnValue(77); // The seed
    await load();
    press('Enter');
    frames(100);
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it('move the stars with every step', () => {
    const before = dots();
    frames(4);
    expect(dots().filter((s, i) => s.x !== before[i]?.x).length).toBeGreaterThan(6);
  });

  it('move the stars on the redraws between two steps as well', () => {
    frames(20, 240); // Now in time with the faster display
    const seen: number[][] = [];
    for (let n = 0; n < 9; n++) {
      frames(1, 240);
      seen.push(dots().slice(0, 3).flatMap(s => [s.x, s.y, s.width]));
    }
    for (let n = 1; n < 9; n++) expect(seen[n], `redraw ${n}`).not.toEqual(seen[n - 1]);
  });

  it('stand still and say PAUSED while the game is paused', () => {
    press('KeyP');
    const paused = dots();
    const state = Object.assign(new GameState(), { isPaused: true });
    const bar = { width: PF_WIDTH, height: SCREEN_HEIGHT, data: new Uint8ClampedArray(PF_WIDTH * SCREEN_HEIGHT * 4) };
    new TitleLineRenderer().renderToImageData(titleText(state), bar as unknown as ImageData, 0);
    expect(titleBar()).toEqual(bar.data.slice(0, titleBar().length));
    frames(9, 144);
    expect(dots()).toEqual(paused);
    press('KeyP');
    frames(5);
    expect(titleBar()).not.toEqual(bar.data.slice(0, titleBar().length));
    expect(dots()).not.toEqual(paused);
  });

  it('fade the background when the shields go up', () => {
    const color = () => String(page.context.marks[0].style);
    expect(color()).toBe('rgba(0,0,0,1)');
    press('KeyS');
    const colors = new Set<string>();
    for (let n = 0; n < 20; n++) { colors.add(color()); frames(1); }
    expect(colors.size).toBeGreaterThan(5);
    expect(color()).not.toBe('rgba(0,0,0,1)');
  });
});
