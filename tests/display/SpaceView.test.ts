import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PF_WIDTH, SCREEN_HEIGHT } from '../../src/constants';
import { GameState } from '../../src/core/GameState';
import { CompositeRenderer } from '../../src/display/CompositeRenderer';
import { ModernRenderer } from '../../src/display/modern/ModernRenderer';
import { Motion } from '../../src/display/modern/Motion';
import { shapeColumns } from '../../src/display/modern/Shapes';
import { ScreenGeometry } from '../../src/display/ScreenGeometry';
import { initExplosion } from '../../src/game/Combat';
import { seedRandom } from '../../src/math/FixedPoint';
import { coordFromSigned } from '../../src/math/PositionVector';
import { ShapeType, ViewMode } from '../../src/types';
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
  renderer = new ModernRenderer(screen, new CompositeRenderer(screen), motion);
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
  state.count256 = (state.count256 + 1) & 0xFF;
  motion.capture(state);
}

/** What is drawn now, without the background and the classic parts */
function drawn(alpha = 1) {
  page.context.marks = [];
  renderer.render(state, alpha);
  return page.context.marks.filter(m => m.kind !== 'rect' && !(m.kind === 'image' && m.width === page.width));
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

it('covers the whole space view and leaves the bars to the classic picture', () => {
  for (const [innerWidth, innerHeight, devicePixelRatio] of [[400, 900, 1], [1000, 900, 1], [1366, 650, 1.25], [1101, 1001, 2]]) {
    vi.unstubAllGlobals();
    ({ page, created } = stubPage({ innerWidth, innerHeight, devicePixelRatio }));
    screen = new ScreenGeometry(page as unknown as HTMLCanvasElement);
    renderer = new ModernRenderer(screen, new CompositeRenderer(screen), motion);
    page.context.marks = [];
    renderer.render(state, 1);

    const [space, ...rest] = page.context.marks;
    expect(space.kind).toBe('rect');
    expect(space.x - space.width / 2).toBeCloseTo(0);
    expect(space.width).toBeCloseTo(page.width);
    expect(space.y - space.height / 2).toBeCloseTo(page.height * 16 / 224);
    expect(space.height).toBeCloseTo(page.height * 192 / 224);

    // Last, the classic picture goes over it: opaque bars, and nothing between them
    expect(rest[rest.length - 1]).toMatchObject({ kind: 'image', width: page.width, height: page.height });
    const { pixels } = created.map(c => c.context).find(c => c.pixels.length > 0)!;
    for (let line = 0; line < SCREEN_HEIGHT; line++) {
      const isBar = line < 16 || line >= 208;
      for (let column = 0; column < PF_WIDTH; column++) expect(pixels[(line * PF_WIDTH + column) * 4 + 3]).toBe(isBar ? 255 : 0);
    }
  }
});
