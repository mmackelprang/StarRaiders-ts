import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { drawRomTextAt } from '../src/display/RomText';
import { GameState } from '../src/core/GameState';
import { ChartHelp, helpLayout } from '../src/display/HelpRenderer';
import { PF_WIDTH, PF_Y_OFFSET, SCREEN_HEIGHT } from '../src/constants';
import { chartHelp, HelpScreen, helpGroups } from '../src/input/KeyBindings';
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

/** Press a key of the game and wait for the step that carries it out. The one before can take 5 frames */
function command(code: string): void {
  press(code);
  frames(5);
}

/** The 160x224 picture of classic graphics */
const classicPicture = () => created.map(c => c.context).find(c => c.pixels.length > 0)!;

/** Texts of modern graphics */
const modernTexts = () => page.context.marks.filter(m => m.kind === 'text').map(m => m.text!);

/** True if the picture has the help for a screen: all texts, or all pixels in classic graphics */
function showsHelp(screen: HelpScreen | 'chart'): boolean {
  if (saved.get(GRAPHICS_KEY) === 'modern') {
    const lines = screen === 'chart' ? chartHelp(false) : helpGroups(screen, false).flatMap(g => g.lines);
    const wanted = lines
      .map(l => (screen === 'title' ? l.longAction ?? l.action : l.action));
    const seen = modernTexts();
    // The end screen itself says CONTINUE too, but not how to close the help
    return wanted.every(text => seen.includes(text)) && seen.includes('CLOSE');
  }
  const expected = { width: PF_WIDTH, height: SCREEN_HEIGHT, data: new Uint8ClampedArray(PF_WIDTH * SCREEN_HEIGHT * 4) };
  // The keys in the chart's grid depend on the markers, those around it do not
  const layout = screen === 'chart'
    ? new ChartHelp().layout(new GameState(), false).filter(t => t.line < 14 || t.line >= 144)
    : helpLayout(screen, false);
  for (const { text, column, line, color } of layout) {
    drawRomTextAt(text, expected as unknown as ImageData, column * 8, PF_Y_OFFSET + line, color);
  }
  const { pixels } = classicPicture();
  return expected.data.every((v, i) => expected.data[i - (i % 4) + 3] === 0 || v === pixels[i]);
}

const showsAnyHelp = () => (['title', 'mission', 'chart', 'end'] as const).some(showsHelp);
const heard = () => FakeAudioContext.last?.heard() ?? [];

describe.each(['classic', 'modern'])('help in the running program with %s graphics', mode => {
  beforeEach(async () => {
    saved.set(GRAPHICS_KEY, mode);
    await load();
  });

  it('opens and closes with both keys on every screen', () => {
    const toggle = (screen: HelpScreen | 'chart') => {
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
      command(view);
      toggle(view === 'KeyG' ? 'chart' : 'mission');
    }
    press('KeyP');
    toggle('chart');
    press('KeyP');
    press('F1');
    command('KeyF'); // Changing the view changes the help with it
    expect(showsHelp('mission')).toBe(true);
    command('KeyG');
    expect(showsHelp('chart')).toBe(true);
    press('F1');
    command('KeyF');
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

it('the font of modern graphics is loaded at once, whatever the graphics, and nobody waits for it', async () => {
  let loads = 0;
  vi.stubGlobal('FontFace', class { load() { loads++; return new Promise(() => {}); } });
  await load();
  expect(loads).toBe(2);
  press('Space');
  expect(classicPicture().pixels.length).toBeGreaterThan(0);
});

it.each(['classic', 'modern'])('the help lists the gamepad as soon as there is one, in %s graphics', async mode => {
  saved.set(GRAPHICS_KEY, mode);
  await load();
  const picture = () => (mode === 'modern' ? modernTexts() : [...classicPicture().pixels]);
  press('F1');
  const without = picture();
  vi.stubGlobal('navigator', { getGamepads: () => [{ axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) }] });
  frames(2);
  expect(picture()).not.toEqual(without);
  if (mode === 'modern') expect(modernTexts()).toContain('STICK  D-PAD');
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

describe('god mode in the running program', () => {
  /** The state of the mission that Enter starts */
  async function startedState() {
    const { GameState } = await import('../src/core/GameState');
    const reset = vi.spyOn(GameState.prototype, 'reset');
    press('Enter');
    const state = reset.mock.contexts[0] as InstanceType<typeof GameState>;
    reset.mockRestore();
    return state;
  }

  it('turns on with xxxxx on the title screen', async () => {
    for (let i = 0; i < 5; i++) press('KeyX');
    expect((await startedState()).godMode).toBe(true);
  });

  it('is off on a plain visit', async () => {
    expect((await startedState()).godMode).toBe(false);
  });

  it('is on from the start with ?god in the address', async () => {
    vi.resetModules();
    ({ page, created, win, doc } = stubPage({ innerWidth: 1100, innerHeight: 900 }));
    vi.stubGlobal('location', { search: '?god' });
    await import('../src/main');
    frames(2);
    expect((await startedState()).godMode).toBe(true);
  });
});

describe('sound in the running program', () => {
  const flyFast = () => {
    press('Enter');
    command('Digit9');
    frames(120);
    expect(heard().length).toBeGreaterThan(0);
  };

  it('plays the engines and the beep of a key', () => {
    press('Enter');
    command('Digit0');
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

  it('beeps on the title screen when xxxxx toggles god mode, and is silent there otherwise', () => {
    for (let i = 0; i < 4; i++) press('KeyX');
    frames(60);
    expect(heard()).toEqual([]);
    press('KeyX');
    expect(heard().map(s => s.kind)).toEqual(['tone']);
    frames(120);
    expect(heard()).toEqual([]);
  });

  it('is silent on the title screen after a mission', () => {
    flyFast();
    press('Escape');
    frames(60);
    press('Space');
    frames(60);
    expect(heard()).toEqual([]);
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
    command('KeyA');
    toggleTwice();
    press('F1');
    toggleTwice();
    press('KeyP');
    toggleTwice();
    press('F1');
    toggleTwice();
    press('KeyP');
    command('KeyF');
    command('KeyH');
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
    expect(modernTexts().join('')).toContain('PAUSED');
    frames(9, 144);
    expect(dots()).toEqual(paused);
    press('KeyP');
    frames(5);
    expect(modernTexts().join('')).not.toContain('PAUSED');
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

describe('the pace of the game', () => {
  type Key = readonly [frame: number, type: 'keydown' | 'keyup', code: string];
  const tap = (frame: number, code: string, held = 1): Key[] => [[frame, 'keydown', code], [frame + held, 'keyup', code]];
  /** A fight with everything in it: both views, a pause, steering, shots and hits */
  const FIGHT: readonly Key[] = [
    ...tap(5, 'KeyS'), ...tap(7, 'KeyC'), ...tap(30, 'KeyT'), ...tap(100, 'ArrowLeft', 60), ...tap(120, 'ArrowUp', 35),
    ...Array.from({ length: 20 }, (_, n) => tap(13 + n * 17, 'Space', 1 + n % 5)).flat(),
    ...tap(170, 'KeyP'), ...tap(195, 'KeyP'), ...tap(240, 'KeyA'), ...tap(270, 'ArrowRight', 40), ...tap(320, 'KeyF'),
    ...tap(400, 'KeyP'),
  ].sort((a, b) => a[0] - b[0]);

  /** Play until the pause at the end. Returns the game, and the frames in which the keys really were pressed */
  async function fight(mode: string, hertz: number, keys = FIGHT) {
    saved.set(GRAPHICS_KEY, mode);
    vi.spyOn(Date, 'now').mockReturnValue(77); // The seed
    now = 0;
    await load();
    const { GameState } = await import('../src/core/GameState');
    const { randomByte } = await import('../src/math/FixedPoint');
    const reset = vi.spyOn(GameState.prototype, 'reset');
    press('Enter');
    const state = reset.mock.contexts[0] as InstanceType<typeof GameState>;
    reset.mockRestore();
    state.frame = 0;
    state.galaxyMap[state.currentSector] = 4;
    // A Zylon torpedo on its way to us
    const [zero, vz] = [{ sign: 1, hi: 0, lo: 0 } as const, 0x80 | 80];
    [state.shapeType[2], state.zylonTorpedoLife, state.obj.zVel[2]] = [0, 62, vz];
    state.setX(2, zero);
    state.setY(2, zero);
    state.setZ(2, { ...zero, hi: 0x0A });
    const pressed: Key[] = [];
    let [steps, explosions] = [0, 0];
    let last = state.count256;
    for (let n = 0; n < 12 * hertz && pressed.length < keys.length; n++) {
      frames(1, hertz);
      steps += (state.count256 - last) & 0xFF;
      last = state.count256;
      if (state.explLife === 0x7F) explosions++;
      for (let next = keys[pressed.length]; next && next[0] <= state.frame; next = keys[pressed.length]) {
        win.dispatchEvent(Object.assign(new Event(next[1]), { code: next[2], key: '', repeat: false }));
        pressed.push([state.frame, next[1], next[2]]);
      }
    }
    frames(10, hertz);
    expect(state.isPaused).toBe(true);
    vi.restoreAllMocks();
    const { frame, soundQueue, ...game } = state;
    return { game: JSON.stringify(game), random: randomByte(), pressed, steps, explosions };
  }

  it('is slower than 60 steps a second in a fight', async () => {
    const { steps, explosions } = await fight('modern', 60);
    expect(explosions).toBeGreaterThan(0);
    expect(steps / 375).toBeGreaterThan(0.25);
    expect(steps / 375).toBeLessThan(0.75);
  });

  it.each([['classic', 50], ['classic', 75], ['modern', 60], ['modern', 144], ['modern', 240]])(
    'gives the same game for the same keys: %s graphics at %i Hz', async (mode, hertz) => {
      const { pressed, explosions, ...here } = await fight(mode, hertz);
      const { pressed: _, explosions: __, ...there } = await fight(mode === 'classic' ? 'modern' : 'classic', 60, pressed);
      expect(here).toEqual(there);
    });

  it('starts every mission anew, and the press that starts it does not fire', async () => {
    const { GameState } = await import('../src/core/GameState');
    const reset = vi.spyOn(GameState.prototype, 'reset');
    const key = (type: string, code: string) => win.dispatchEvent(Object.assign(new Event(type), { code, key: '', repeat: false }));
    const begin = () => {
      key('keydown', 'Space');
      frames(1);
      const state = reset.mock.contexts[0] as InstanceType<typeof GameState>;
      const steps = Array.from({ length: 12 }, () => { frames(1); return state.count256; });
      expect(state.torpedoLife).toEqual([0, 0]);
      expect(state.drainShields).toBe(0);
      key('keyup', 'Space');
      frames(1);
      return steps;
    };
    const first = begin();
    key('keydown', 'KeyC'); // A long step, with more keys waiting for its end
    frames(2);
    key('keydown', 'KeyS');
    key('keydown', 'Space');
    frames(1);
    key('keyup', 'Space');
    press('Escape');
    frames(70);
    press('Space');
    expect(begin()).toEqual(first);
    reset.mockRestore();
  });

  it('moves the picture in every frame of a long step in modern graphics', async () => {
    saved.set(GRAPHICS_KEY, 'modern');
    await load();
    press('Enter');
    frames(60);
    press('KeyC'); // This step takes 4 frames
    const seen = [1, 2, 3].map(() => { frames(1); return JSON.stringify(dots()); });
    expect(new Set(seen).size).toBe(3);
  });

  it('reacts to P, V, F1 and Escape within a long step', async () => {
    press('Enter');
    press('KeyC');
    press('KeyC');
    press('KeyV');
    expect(isModern()).toBe(true);
    press('F1');
    saved.set(GRAPHICS_KEY, 'modern');
    expect(showsHelp('mission')).toBe(true);
    press('F1');
    press('KeyP');
    expect(modernTexts().join('')).toContain('PAUSED');
    press('Escape');
    press('F1');
    expect(showsHelp('end')).toBe(true);
  });
});
