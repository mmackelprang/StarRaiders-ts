import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PF_WIDTH } from '../../src/constants';
import { GameState } from '../../src/core/GameState';
import { atariColorToRGB } from '../../src/display/AtariPalette';
import { CompositeRenderer } from '../../src/display/CompositeRenderer';
import { DisplayOptions } from '../../src/display/DisplayOptions';
import { ARROW_COLOR, arrowShapes, edgePoint, enemyArrows, Point } from '../../src/display/EnemyArrows';
import { contrast } from '../../src/display/modern/Paint';
import { PIXEL_ASPECT } from '../../src/constants';
import { ModernRenderer } from '../../src/display/modern/ModernRenderer';
import { Motion } from '../../src/display/modern/Motion';
import { ScreenGeometry } from '../../src/display/ScreenGeometry';
import { isVisibleZylon } from '../../src/game/GodMode';
import { coordFromSigned } from '../../src/math/PositionVector';
import { ShapeType, ViewMode } from '../../src/types';
import { fakeScreen, RecordingCanvas, stubPage } from '../helpers/RecordingCanvas';

let state: GameState;

/** A Zylon fighter in slot i; column and row as the projection would give them, -1 if off screen */
function zylon(i: number, x: number, y: number, z: number, column = -1, row = -1): void {
  state.shapeType[i] = ShapeType.ZylonFighter;
  state.setX(i, coordFromSigned(x));
  state.setY(i, coordFromSigned(y));
  state.setZ(i, coordFromSigned(z));
  state.pixelColumn[i] = column;
  state.pixelRow[i] = row;
}

function emptySlot(i: number): void {
  state.setZ(i, coordFromSigned(0));
  state.pixelColumn[i] = state.pixelRow[i] = -1;
}

beforeEach(() => {
  state = new GameState();
  state.reset();
  state.godMode = true;
  state.viewMode = ViewMode.Front;
  state.warpState = 0;
  state.isStarbaseSector = false;
  state.galaxyMap[state.currentSector] = 2;
  emptySlot(0);
  emptySlot(1);
});

describe('enemyArrows', () => {
  it('no arrows with god off, in chart/scan view, in warp, or in a starbase sector', () => {
    zylon(0, 5000, 0, 1000);
    expect(enemyArrows(state)).toHaveLength(1);
    const cases: [string, () => void][] = [
      ['god off', () => { state.godMode = false; }],
      ['chart', () => { state.viewMode = ViewMode.GalacticChart; }],
      ['scan', () => { state.viewMode = ViewMode.LongRangeScan; }],
      ['warp', () => { state.warpState = 0x7F; }],
      ['starbase sector', () => { state.isStarbaseSector = true; state.galaxyMap[state.currentSector] = 5; }],
      ['empty sector', () => { state.galaxyMap[state.currentSector] = 0; }],
    ];
    for (const [what, change] of cases) {
      const before = JSON.stringify(state.obj);
      change();
      expect(enemyArrows(state), what).toEqual([]);
      expect(JSON.stringify(state.obj), what).toBe(before); // Reads only
      state.godMode = true;
      state.viewMode = ViewMode.Front;
      state.warpState = 0;
      state.isStarbaseSector = false;
      state.galaxyMap[state.currentSector] = 2;
    }
  });

  it('no arrows on the end screen of a mission', () => {
    zylon(0, 5000, 0, 1000);
    expect(enemyArrows(state)).toHaveLength(1);
    state.isGameOver = true;
    expect(enemyArrows(state)).toEqual([]);
  });

  it('an on-screen Zylon gives no arrow', () => {
    zylon(0, 0, 0, 2560, 80, 48);
    expect(isVisibleZylon(state, 0)).toBe(true);
    expect(enemyArrows(state)).toEqual([]);
  });

  it('a Zylon far to the right gives an edge arrow pointing right', () => {
    zylon(0, 20000, 100, 1000);
    const arrows = enemyArrows(state);
    expect(arrows).toHaveLength(1);
    const arrow = arrows[0];
    if (arrow.kind !== 'edge') throw new Error(arrow.kind);
    expect(arrow.dx).toBeGreaterThan(0);
    expect(Math.abs(arrow.dy)).toBeLessThan(0.05);
    // Placed at the right edge of the space view, a little inside
    const { column, row } = edgePoint(arrow);
    expect(column).toBeGreaterThan(PF_WIDTH - 10);
    expect(column).toBeLessThan(PF_WIDTH);
    expect(Math.abs(row - 48)).toBeLessThan(3);
  });

  it('a Zylon above gives an arrow pointing up on the screen', () => {
    zylon(1, 0, 20000, 1000);
    const [arrow] = enemyArrows(state);
    if (arrow.kind !== 'edge') throw new Error(arrow.kind);
    expect(arrow.dy).toBeLessThan(0);
    expect(edgePoint(arrow).row).toBeLessThan(10);
  });

  it('points the way the aft view draws: x to the right stays right', () => {
    state.viewMode = ViewMode.Aft;
    zylon(0, 20000, 0, -1000);
    const [arrow] = enemyArrows(state);
    if (arrow.kind !== 'edge') throw new Error(arrow.kind);
    expect(arrow.dx).toBeGreaterThan(0);
  });

  it('a Zylon behind the ship gives a behind arrow, in the Front view, and the reverse in Aft', () => {
    zylon(0, 0, 0, -2560);
    expect(enemyArrows(state)).toEqual([{ kind: 'behind' }]);
    state.viewMode = ViewMode.Aft;
    zylon(0, 0, 0, -2560, 80, 48);
    expect(enemyArrows(state)).toEqual([]); // In the aft view it is in sight
    zylon(0, 0, 0, 2560);
    expect(enemyArrows(state)).toEqual([{ kind: 'behind' }]);
  });

  it('a Zylon in view but too far to draw gives a far marker at its place', () => {
    zylon(0, 0, 0, 0x3000, 90, 40);
    expect(isVisibleZylon(state, 0)).toBe(false);
    expect(enemyArrows(state)).toEqual([{ kind: 'far', slot: 0, column: 90, row: 40 }]);
  });

  it('one entry for each live ship, none for the Zylon torpedo or a meteor', () => {
    zylon(0, 20000, 0, 1000);
    zylon(1, 0, 0, -1000);
    zylon(2, -20000, 0, 1000);
    expect(enemyArrows(state).map(a => a.kind)).toEqual(['edge', 'behind']);
  });
});

describe('drawing the arrows', () => {
  afterEach(() => vi.unstubAllGlobals());

  const arrowRGB = atariColorToRGB(ARROW_COLOR).join();

  /** Pixels of the arrow colour in the classic space view */
  function classicArrowPixels(): number {
    const { screen, pixel } = fakeScreen();
    new CompositeRenderer(screen, new DisplayOptions()).render(state);
    let count = 0;
    for (let line = 16; line < 208; line++) {
      for (let column = 0; column < PF_WIDTH; column++) if (pixel(column, line).join() === arrowRGB) count++;
    }
    return count;
  }

  it('classic: an edge, a behind and a far arrow light pixels only with god on', () => {
    zylon(0, 20000, 0, 1000);
    zylon(1, 0, 0, -1000);
    for (let i = 5; i < 17; i++) state.setZ(i, coordFromSigned(-1000)); // No stars in the way
    const on = classicArrowPixels();
    expect(on).toBeGreaterThan(10);
    state.godMode = false;
    expect(classicArrowPixels()).toBe(0);
    state.godMode = true;
    emptySlot(1);
    zylon(0, 0, 0, 0x3000, 90, 40);
    expect(classicArrowPixels()).toBeGreaterThan(4);
  });

  it('modern: arrows are filled shapes in the arrow colour, only with god on', () => {
    let page: RecordingCanvas;
    ({ page } = stubPage({ innerWidth: 1280, innerHeight: 2000 }));
    const screen = new ScreenGeometry(page as unknown as HTMLCanvasElement);
    const motion = new Motion();
    const options = new DisplayOptions();
    const renderer = new ModernRenderer(screen, new CompositeRenderer(screen, options), motion, options);
    zylon(0, 20000, 0, 1000);
    zylon(1, 0, 0, -1000);
    motion.capture(state);
    const style = `rgba(${atariColorToRGB(ARROW_COLOR).join()},1)`;
    const arrowMarks = () => {
      page.context.marks = [];
      renderer.render(state, 1, state.frame + 1);
      return page.context.marks.filter(m => m.style === style);
    };
    // One triangle at the edge, two chevrons behind
    expect(arrowMarks().filter(m => m.kind === 'shape')).toHaveLength(3);
    state.godMode = false;
    expect(arrowMarks()).toHaveLength(0);
  });
});

describe('the arrows read clearly', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Unit screen direction, in scan lines, of an edge arrow */
  const screenDirection = (dx: number, dy: number) => {
    const [x, y] = [dx * PIXEL_ASPECT, dy * 2];
    const length = Math.hypot(x, y);
    return { x: x / length, y: y / length };
  };
  const DIRECTIONS = Array.from({ length: 16 }, (_, k) => {
    const angle = (k / 16) * 2 * Math.PI + 0.1;
    return { dx: Math.cos(angle), dy: Math.sin(angle) };
  }).concat([{ dx: -0.636, dy: -0.772 }]); // Up and left, as UAT found it

  it('an edge arrow is longer than wide, with one tip that is its farthest point along its way', () => {
    for (const { dx, dy } of DIRECTIONS) {
      const [shape] = arrowShapes({ kind: 'edge', dx, dy });
      const u = screenDirection(dx, dy);
      const along = shape.map((p: Point) => p.x * u.x + p.y * u.y);
      const across = shape.map((p: Point) => -p.x * u.y + p.y * u.x);
      const length = Math.max(...along) - Math.min(...along);
      const width = Math.max(...across) - Math.min(...across);
      expect(length, `${dx},${dy}`).toBeGreaterThan(1.5 * width);
      const sorted = [...along].sort((a, b) => b - a);
      expect(sorted[0] - sorted[1], `${dx},${dy}: a single tip`).toBeGreaterThan(5);
    }
  });

  /** Lit arrow pixels of the classic space view, in scan lines from its top left */
  function classicPixels(): Point[] {
    const { screen, pixel } = fakeScreen();
    new CompositeRenderer(screen, new DisplayOptions()).render(state);
    const rgb = atariColorToRGB(ARROW_COLOR).join();
    const lit: Point[] = [];
    for (let line = 16; line < 208; line++) {
      for (let column = 0; column < PF_WIDTH; column++) {
        if (pixel(column, line).join() === rgb) lit.push({ x: (column + 0.5) * PIXEL_ASPECT, y: line - 16 + 0.5 });
      }
    }
    return lit;
  }

  it('classic: the pixels of an edge arrow reach farthest at its tip', () => {
    for (let i = 5; i < 17; i++) state.setZ(i, coordFromSigned(-1000));
    for (const { dx, dy } of DIRECTIONS) {
      zylon(0, Math.round(dx * 20000), Math.round(-dy * 20000), 1000);
      const lit = classicPixels();
      expect(lit.length, `${dx},${dy}`).toBeGreaterThan(12);
      const u = screenDirection(dx, dy);
      const along = lit.map(p => p.x * u.x + p.y * u.y);
      const across = lit.map(p => -p.x * u.y + p.y * u.x);
      const axis = (Math.max(...across) + Math.min(...across)) / 2;
      // The farthest pixel along the way is on the axis: a point, not a corner
      const tip = along.indexOf(Math.max(...along));
      expect(Math.abs(across[tip] - axis), `${dx},${dy}: tip on the axis`).toBeLessThan(2.5);
      // The broad head is in front, the narrow shaft behind
      const [low, high] = [Math.min(...along), Math.max(...along)];
      const spread = (from: number, to: number) => {
        const part = across.filter((_, k) => along[k] >= low + from * (high - low) && along[k] <= low + to * (high - low));
        return Math.max(...part) - Math.min(...part);
      };
      expect(spread(0.5, 1), `${dx},${dy}: head in front`).toBeGreaterThan(spread(0, 0.35) + 2);
    }
  });

  it('classic: the behind sign is two V chevrons, open at the top', () => {
    for (let i = 5; i < 17; i++) state.setZ(i, coordFromSigned(-1000));
    zylon(0, 0, 0, -1000);
    const lit = classicPixels();
    const middle = 80 * PIXEL_ASPECT;
    for (const y of [192 - 16, 192 - 8]) {
      const near = (p: Point, x: number, line: number) => Math.abs(p.x - x) < 1.2 && Math.abs(p.y - line) < 0.6;
      // Lit at both upper ends, dark in the notch between them, lit at the bottom tip
      expect(lit.some(p => near(p, middle - 6, y - 2.5)), `left arm at ${y}`).toBe(true);
      expect(lit.some(p => near(p, middle + 6, y - 2.5)), `right arm at ${y}`).toBe(true);
      expect(lit.some(p => near(p, middle, y - 2.5)), `notch at ${y}`).toBe(false);
      expect(lit.some(p => near(p, middle, y + 2.5)), `tip at ${y}`).toBe(true);
    }
  });

  it('the colour stands out on every background of the space view where arrows appear', () => {
    const arrow = atariColorToRGB(ARROW_COLOR);
    // Black, shields, red alert, shields hit, ship destroyed (Signals.ts). 0x4F is the colour of near stars, not a background
    for (const background of [0x00, 0xA0, 0x42, 0x52, 0x24]) {
      expect(contrast(arrow, atariColorToRGB(background)), background.toString(16)).toBeGreaterThan(2.5);
    }
    // Not a colour of a target: grey Zylons, purple torpedoes, green meteors
    expect([0x00, 0x50, 0xA0].includes(ARROW_COLOR & 0xF0)).toBe(false);
  });

  it('modern: the far marker glides between game steps', () => {
    const { page } = stubPage({ innerWidth: 1280, innerHeight: 2000 });
    const screen = new ScreenGeometry(page as unknown as HTMLCanvasElement);
    const motion = new Motion();
    const options = new DisplayOptions();
    const renderer = new ModernRenderer(screen, new CompositeRenderer(screen, options), motion, options);
    const capture = (x: number, column: number) => {
      zylon(0, x, 0, 0x3000, column, 48);
      state.obj.xVel[0] = 40;
      state.frame++;
      state.count256 = (state.count256 + 1) & 0xFF;
      motion.capture(state);
    };
    capture(0, 80);
    capture(40, 81);
    const style = `rgba(${atariColorToRGB(ARROW_COLOR).join()},1)`;
    const middle = (alpha: number) => {
      page.context.marks = [];
      renderer.render(state, alpha, state.frame + alpha);
      const rects = page.context.marks.filter(m => m.style === style && m.kind === 'rect');
      expect(rects.length).toBeGreaterThan(0);
      return rects.reduce((sum, m) => sum + m.x, 0) / rects.length;
    };
    const [start, half, end] = [0, 0.5, 1].map(middle);
    expect(end).toBeGreaterThan(start);
    expect(half).toBeGreaterThan(start + 0.25 * (end - start));
    expect(half).toBeLessThan(end - 0.25 * (end - start));
  });
});
