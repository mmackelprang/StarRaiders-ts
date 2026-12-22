import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { CompositeRenderer } from '../../src/display/CompositeRenderer';
import { PFCOLORTAB } from '../../src/data/ColorTables';
import { atariColorToRGB } from '../../src/display/AtariPalette';
import { DisplayOptions } from '../../src/display/DisplayOptions';
import { ModernRenderer } from '../../src/display/modern/ModernRenderer';
import { Motion } from '../../src/display/modern/Motion';
import { shapeColumns } from '../../src/display/modern/Shapes';
import { ScreenGeometry } from '../../src/display/ScreenGeometry';
import { initExplosion } from '../../src/game/Combat';
import { seedRandom } from '../../src/math/FixedPoint';
import { coordFromSigned } from '../../src/math/PositionVector';
import { HitBadness, ShapeType, ViewMode } from '../../src/types';
import { RecordingCanvas, stubPage } from '../helpers/RecordingCanvas';

/** Canvas pixels per scan line and per column: the canvas is 1280x1045 */
const LINE = 1045 / 224;
const COLUMN = 1280 / 160;

let page: RecordingCanvas;
let created: RecordingCanvas[];
let screen: ScreenGeometry;
let state: GameState;
let motion: Motion;
let renderer: ModernRenderer;

beforeEach(() => {
  ({ page, created } = stubPage({ innerWidth: 1280, innerHeight: 2000 }));
  screen = new ScreenGeometry(page as unknown as HTMLCanvasElement);
  seedRandom(5);
  state = new GameState();
  for (let i = 5; i < 17; i++) put(i, 0, 0, -1000); // No stars in front of us
  motion = new Motion();
  renderer = new ModernRenderer(screen, new CompositeRenderer(screen, new DisplayOptions()), motion, new DisplayOptions());
});

afterEach(() => vi.unstubAllGlobals());

function put(i: number, x: number, y: number, z: number, shape?: ShapeType): void {
  state.setX(i, coordFromSigned(x));
  state.setY(i, coordFromSigned(y));
  state.setZ(i, coordFromSigned(z));
  state.pixelColumn[i] = 80; // As after a projection: not recycled
  if (shape !== undefined) state.shapeType[i] = shape;
}

function step(): void {
  state.frame++;
  state.count256 = (state.count256 + 1) & 0xFF;
  motion.capture(state);
}

/** What is drawn now, without the background and the texts */
function drawn(alpha = 1) {
  page.context.marks = [];
  renderer.render(state, alpha, state.frame + alpha);
  return page.context.marks.filter(m => m.kind !== 'rect' && m.kind !== 'text');
}

describe('ships', () => {
  const SHIPS = [ShapeType.ZylonFighter, ShapeType.ZylonCruiser, ShapeType.ZylonBasestar, ShapeType.Meteor, ShapeType.TransferVessel];

  it.each(SHIPS)('are drawn in their place and size: shape %i', shape => {
    put(0, 0, 0, 700, shape);
    step();
    const [ship, ...others] = drawn().filter(m => m.kind === 'shape');
    expect(others).toEqual([]);
    expect(ship.x).toBeCloseTo(80 * COLUMN);
    expect(ship.y).toBeCloseTo((16 + 48 * 2 + 1) * LINE); // Below the title bar
    expect(ship.width / COLUMN).toBeCloseTo(shapeColumns(shape, 700), 0);
  });

  it('are seen up to 8192 KM, in front and aft view, at the size of their distance', () => {
    for (const [view, direction] of [[ViewMode.Front, 1], [ViewMode.Aft, -1]]) {
      state.viewMode = view;
      for (const [distance, isSeen] of [[256, true], [5000, true], [8191, true], [8192, false], [20_000, false], [-500, false]] as const) {
        put(0, 0, 0, direction * distance, ShapeType.ZylonFighter);
        motion.reset();
        step();
        const ships = drawn().filter(m => m.kind === 'shape');
        expect(ships.length, `${distance} KM, view ${view}`).toBe(isSeen ? 1 : 0);
        if (isSeen) expect(ships[0].width / COLUMN).toBeCloseTo(shapeColumns(ShapeType.ZylonFighter, distance), 1);
      }
    }
  });

  it.each(SHIPS)('far away are at least the solid dot of classic graphics, 1 column by 2 lines: shape %i', shape => {
    for (const distance of [5888, 6500, 7500, 8191]) {
      put(0, 0, 0, distance, shape);
      motion.reset();
      step();
      const dots = drawn().filter(m => m.kind === 'dot');
      expect(dots.length, `${distance} KM`).toBe(1);
      const [dot] = dots;
      expect(dot.opacity).toBeCloseTo(1);
      expect(dot.x).toBeCloseTo(80 * COLUMN);
      expect(dot.y).toBeCloseTo((16 + 48 * 2 + 1) * LINE);
      expect(Math.PI * dot.width * dot.height / 4).toBeGreaterThanOrEqual(COLUMN * 2 * LINE - 1e-6);
    }
  });

  it('a distant starbase is as bright as the classic one on average', () => {
    state.isStarbaseSector = true;
    // Its brightness runs through all 16 values in the ROM, at every distance (asm lines 3719-3722)
    const classic = Array.from({ length: 16 }, (_, b) => atariColorToRGB(0x20 | b)[0]).reduce((a, b) => a + b) / 16;
    for (const distance of [5888, 8191]) {
      put(2, 0, 0, distance, ShapeType.StarbaseCenter);
      motion.reset();
      let red = 0;
      for (let n = 0; n < 64; n++) {
        step();
        red += Number(/rgba?\((\d+)/.exec(String(drawn().find(m => m.kind === 'dot')!.style))![1]) / 64;
      }
      expect(red, `${distance} KM`).toBeGreaterThan(0.95 * classic);
    }
  });

  it('get their dot gradually, and none while their outline is large enough', () => {
    let last = 0;
    for (let distance = 256; distance < 8192; distance += 64) {
      put(0, 0, 0, distance, ShapeType.ZylonFighter);
      motion.reset();
      step();
      const opacity = drawn().find(m => m.kind === 'dot')?.opacity ?? 0;
      if (distance <= 0xC00) expect(opacity).toBe(0);
      expect(opacity - last, `${distance} KM`).toBeGreaterThanOrEqual(-1e-6);
      expect(opacity - last).toBeLessThan(0.1);
      last = opacity;
    }
  });

  it('move between two steps', () => {
    put(0, 0, 0, 1000, ShapeType.ZylonFighter);
    step();
    put(0, 100, 0, 1000);
    step();
    const [start, middle, end] = [0, 0.5, 1].map(alpha => drawn(alpha).find(m => m.kind === 'shape')!.x);
    expect(end - start).toBeGreaterThan(3 * COLUMN);
    expect(middle).toBeGreaterThan(start + COLUMN);
    expect(middle).toBeLessThan(end - COLUMN);
  });
});

describe('the order of overlapping PLAYERs', () => {
  const order = () => drawn().filter(m => m.kind === 'shape').map(m => Math.round(m.width / COLUMN));

  it('puts lower numbers in front', () => {
    put(0, 0, 0, 0xD00, ShapeType.ZylonFighter);
    put(1, 0, 0, 0x100, ShapeType.ZylonFighter);
    step();
    const [back, front] = order();
    expect(back).toBeGreaterThan(front);
  });

  it('puts the transfer vessel in front of a starbase in front view, and behind it in aft view', () => {
    state.isStarbaseSector = true;
    for (const [view, direction] of [[ViewMode.Front, 1], [ViewMode.Aft, -1]]) {
      state.viewMode = view;
      put(2, 0, 0, direction * 0x100, ShapeType.StarbaseCenter);
      put(4, 0, 0, direction * 0x100, ShapeType.TransferVessel);
      motion.reset();
      step();
      expect(order()).toEqual(view === ViewMode.Front ? [24, 8] : [8, 24]);
    }
  });
});

describe('explosions', () => {
  const dots = () => drawn().filter(m => m.kind === 'dot');
  const flash = () => Math.max(0, ...drawn().filter(m => m.kind === 'image' && m.width > 12 * LINE).map(m => m.opacity));

  beforeEach(() => {
    put(0, 0, 0, 800, ShapeType.ZylonFighter);
    initExplosion(state, 0);
    state.explLife = 0x7F;
    step();
  });

  it('draw 32 fragments that fade out', () => {
    expect(dots()).toHaveLength(32);
    const before = dots()[0].opacity;
    state.explLife = 20;
    step();
    expect(dots()).toHaveLength(32);
    expect(dots()[0].opacity).toBeLessThan(before / 2);
  });

  it('flash once, and not again after a change of view', () => {
    expect(flash()).toBeGreaterThan(0.8);
    state.explLife = 60;
    step();
    expect(flash()).toBe(0);
    state.viewMode = ViewMode.LongRangeScan;
    step();
    state.viewMode = ViewMode.Front;
    step();
    expect(flash()).toBe(0);
  });
});

describe('stars', () => {
  const star = (alpha = 1) => drawn(alpha).find(m => m.kind === 'dot')!;

  it('fade in when recycled, but are bright at once after a change of view, also while paused', () => {
    put(5, 500, 0, 2000);
    step();
    expect(star().opacity).toBe(1);
    step();
    state.pixelColumn[5] = -1; // As initStar leaves it
    step();
    expect(star().opacity).toBeLessThan(0.3);

    state.viewMode = ViewMode.Aft;
    state.initStars();
    motion.capture(state); // Paused: no step, so the stars stay unprojected
    motion.capture(state);
    const stars = drawn().filter(m => m.kind === 'dot');
    expect(stars.length).toBeGreaterThan(3);
    expect(stars.every(s => s.opacity === 1)).toBe(true);
  });
});

it('covers the whole picture in every window, and uses nothing of the classic one', () => {
  for (const [innerWidth, innerHeight, devicePixelRatio] of [[400, 900, 1], [1000, 900, 1], [1366, 650, 1.25], [1101, 1001, 2]]) {
    vi.unstubAllGlobals();
    ({ page, created } = stubPage({ innerWidth, innerHeight, devicePixelRatio }));
    screen = new ScreenGeometry(page as unknown as HTMLCanvasElement);
    renderer = new ModernRenderer(screen, new CompositeRenderer(screen, new DisplayOptions()), motion, new DisplayOptions());
    page.context.marks = [];
    renderer.render(state, 1, state.frame + 1);

    const { marks } = page.context;
    const bands = marks.filter(m => m.kind === 'rect' && m.width > page.width / 2).sort((a, b) => a.y - b.y);
    expect(bands.map(m => m.height / page.height * 224)).toEqual([16, 192, 16].map(h => expect.closeTo(h)));
    let bottom = 0;
    for (const band of bands) {
      expect([band.x - band.width / 2, band.width, band.y - band.height / 2]).toEqual([0, page.width, bottom].map(v => expect.closeTo(v)));
      bottom += band.height;
    }
    expect(bottom).toBeCloseTo(page.height);
    expect(marks.filter(m => m.kind === 'image' && m.width >= page.width)).toEqual([]);
    expect(created.every(c => c.context.pixels.length === 0)).toBe(true);
  }
});

describe('full-screen signals', () => {
  const background = () => {
    page.context.marks = [];
    renderer.render(state, 1, state.frame + 1);
    const { style } = page.context.marks[0];
    return /rgba\((\d+),(\d+),(\d+),1\)/.exec(String(style))!.slice(1).map(Number);
  };

  it('fade in within a sixth of a second to the classic colour', () => {
    for (let n = 0; n < 20; n++) { step(); background(); }
    state.shieldsColor = 0xA0;
    const colors = Array.from({ length: 15 }, () => { step(); return background(); });
    expect(colors[14]).toEqual(atariColorToRGB(0xA0));
    const changes = colors.slice(1).map((c, i) => Math.max(...c.map((v, axis) => Math.abs(v - colors[i][axis]))));
    expect(Math.max(...changes)).toBeLessThanOrEqual(Math.ceil(Math.max(...atariColorToRGB(0xA0)) / 10) + 1);
  });

  it('flash at most three times a second, also while the player switches graphics', () => {
    const classicShown = () => atariColorToRGB(classic.signals(state).background); // As its render() does
    const classic = new CompositeRenderer(screen, new DisplayOptions());
    renderer = new ModernRenderer(screen, classic, motion, new DisplayOptions());
    const light: number[] = [];
    for (let f = 0; f < 1500; f++) {
      if (f % 300 === 0) state.redAlertLife = 255;
      state.hitBadness = f % 40 < 17 ? HitBadness.ShieldsHit : HitBadness.NoHit;
      state.shieldsColor = f % 8 < 4 ? 0xA0 : 0;
      if (state.redAlertLife > 0) state.redAlertLife--;
      step();
      light.push((f % 14 < 7 ? background() : classicShown()).reduce((a, b) => a + b));
    }
    // Turning points of the brightness: a flash is one up and one down. Rounding within a fade is none
    const turns: number[] = [];
    let [direction, extreme] = [0, light[0]];
    light.forEach((l, f) => {
      const change = l - extreme;
      if (Math.sign(change) === direction) extreme = l;
      else if (Math.abs(change) > 6) { turns.push(f); direction = Math.sign(change); extreme = l; }
    });
    expect(turns.length).toBeGreaterThan(10);
    for (const start of turns) expect(turns.filter(f => f >= start && f < start + 60).length).toBeLessThanOrEqual(6);
  });

  it('colour the nearest stars during a red alert', () => {
    put(5, 100, 0, 200);
    state.redAlertLife = 0x1F;
    for (let n = 0; n < 15; n++) { step(); drawn(); }
    expect(String(drawn().find(m => m.kind === 'dot')!.style)).toBe(`rgba(${near(0x4F, 200)},1)`);
  });

  /** Mix of the near and the middle star colour */
  function near(color: number, distance: number): string {
    const [a, b] = [atariColorToRGB(color), atariColorToRGB(PFCOLORTAB[1])];
    return a.map((c, i) => Math.round(c + (b[i] - c) * distance / 0x800)).join();
  }
});
