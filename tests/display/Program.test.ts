import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Mark, RecordingCanvas, stubPage } from '../helpers/RecordingCanvas';

/** The whole program in modern graphics, played with keys and without a browser */
let page: RecordingCanvas;
let win: EventTarget;
let doc: EventTarget;
let nextFrame: (now: number) => void;
let now: number;
let saved: Map<string, string>;

beforeEach(() => {
  now = 0;
  saved = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  });
  vi.stubGlobal('performance', { now: () => now });
  vi.stubGlobal('navigator', { getGamepads: () => [null] });
  vi.stubGlobal('requestAnimationFrame', (f: typeof nextFrame) => { nextFrame = f; return 1; });
  vi.spyOn(Date, 'now').mockReturnValue(77);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function load(): Promise<void> {
  vi.resetModules();
  ({ page, win, doc } = stubPage({ innerWidth: 1100, innerHeight: 900 }));
  await import('../../src/main');
  refresh(60, 2);
}

function refresh(hertz: number, count: number): void {
  for (let i = 0; i < count; i++) {
    page.context.marks = [];
    nextFrame(now += 1000 / hertz);
  }
}

function press(code: string): void {
  const event = (type: string) => Object.assign(new Event(type), { code, key: '', repeat: false });
  doc.dispatchEvent(event('keydown'));
  win.dispatchEvent(event('keydown'));
  refresh(60, 1);
  win.dispatchEvent(event('keyup'));
  refresh(60, 1);
}

const isModern = () => page.context.marks.some(m => m.kind === 'dot');
const stars = (): Mark[] => page.context.marks.filter(m => m.kind === 'dot');

describe('the V key', () => {
  it('switches in every state of the game, and is remembered on the next visit', async () => {
    await load();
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
    press('KeyP');
    toggleTwice();
    press('KeyP');
    press('KeyF');
    press('KeyH');
    refresh(60, 60);
    toggleTwice();
    press('Escape');
    toggleTwice();
    press('KeyV');

    await load();
    press('Enter');
    expect(isModern()).toBe(true);
  });

  it('switches on the title screen for the mission that follows', async () => {
    await load();
    press('KeyV');
    press('Enter');
    expect(isModern()).toBe(true);
  });
});

describe('modern graphics in the running program', () => {
  beforeEach(async () => {
    saved.set('star-raiders-graphics', 'modern');
    await load();
    press('Enter');
    refresh(60, 100);
  });

  it('move the stars with every step', () => {
    const before = stars();
    refresh(60, 4);
    const moved = stars().filter((s, i) => s.x !== before[i]?.x);
    expect(moved.length).toBeGreaterThan(6);
  });

  it('move the stars on the redraws between two steps as well', () => {
    refresh(240, 20); // Now in time with the faster display
    const sizes: number[][] = [];
    for (let n = 0; n < 9; n++) {
      refresh(240, 1);
      sizes.push(stars().slice(0, 3).flatMap(s => [s.x, s.y, s.width]));
    }
    for (let n = 1; n < 9; n++) expect(sizes[n], `redraw ${n}`).not.toEqual(sizes[n - 1]);
  });
});
