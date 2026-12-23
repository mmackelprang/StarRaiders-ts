import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PF_WIDTH, SCREEN_HEIGHT } from '../../../src/constants';
import { GameState } from '../../../src/core/GameState';
import { PFCOLORTAB } from '../../../src/data/ColorTables';
import { TITLE_PHRASES } from '../../../src/data/PhraseTable';
import { RANK_NAMES } from '../../../src/data/RankTables';
import { atariColorToRGB } from '../../../src/display/AtariPalette';
import { CompositeRenderer } from '../../../src/display/CompositeRenderer';
import { DisplayOptions } from '../../../src/display/DisplayOptions';
import { drawStatusBar, drawTitleBar } from '../../../src/display/modern/Bars';
import { ChartView } from '../../../src/display/modern/ChartView';
import { CHART_PANEL, HelpPanel, helpPanels, keysOf } from '../../../src/display/modern/HelpView';
import { ModernRenderer } from '../../../src/display/modern/ModernRenderer';
import { Motion } from '../../../src/display/modern/Motion';
import { RGB } from '../../../src/display/modern/Paint';
import { LEVEL_NAMES } from '../../../src/display/TitleScreen';
import { ScreenGeometry } from '../../../src/display/ScreenGeometry';
import { LOCK_ON } from '../../../src/game/AttackComputer';
import { scanPosition } from '../../../src/game/Scan';
import { chartHelp, helpGroups, HelpScreen } from '../../../src/input/KeyBindings';
import { coordFromSigned } from '../../../src/math/PositionVector';
import { ShapeType, SubSystem, ViewMode } from '../../../src/types';
import { Mark, RecordingCanvas, RecordingContext, stubPage } from '../../helpers/RecordingCanvas';

/** Canvas pixels per scan line and per column: the canvas is 1280x1045 */
const LINE = 1045 / 224;
const COLUMN = 1280 / 160;

let page: RecordingCanvas;
let state: GameState;
let motion: Motion;
let options: DisplayOptions;
let classic: CompositeRenderer;
let renderer: ModernRenderer;

beforeEach(() => {
  ({ page } = stubPage({ innerWidth: 1280, innerHeight: 2000 }));
  const screen = new ScreenGeometry(page as unknown as HTMLCanvasElement);
  state = new GameState();
  state.reset();
  for (let i = 0; i < 17; i++) put(i, 0, -1000);
  motion = new Motion();
  options = new DisplayOptions();
  classic = new CompositeRenderer(screen, options);
  renderer = new ModernRenderer(screen, classic, motion, options);
  step();
});

afterEach(() => {
  vi.unstubAllGlobals();
  RecordingContext.letterWidth = 0.66;
});

function put(i: number, x: number, z: number, shape?: ShapeType): void {
  state.setX(i, coordFromSigned(x));
  state.setY(i, coordFromSigned(0));
  state.setZ(i, coordFromSigned(z));
  state.pixelColumn[i] = 80;
  if (shape !== undefined) state.shapeType[i] = shape;
}

function step(count = 1): void {
  for (let n = 0; n < count; n++) {
    state.frame++;
    state.count256 = (state.count256 + 1) & 0xFF;
    motion.capture(state);
  }
}

function marks(alpha = 1): Mark[] {
  page.context.marks = [];
  renderer.render(state, alpha, state.frame + alpha);
  return page.context.marks;
}

const texts = (all = marks()) => all.filter(m => m.kind === 'text');
/** Letters from left to right, line by line, without spaces */
const words = (all = marks()) => texts(all).map(m => m.text).join('').split(' ').join('');
const rgba = (color: number) => `rgba(${atariColorToRGB(color).join()},1)`;

const rgbOf = (style: unknown) => /rgba?\(([^)]*)\)/.exec(String(style))![1].split(',').slice(0, 3).map(Number);
const sum = (color: number[]) => color.reduce((a, b) => a + b, 0);
/** As WCAG defines it, worked out apart from the game's own function */
function contrast(a: number[], b: number[]): number {
  const [low, high] = [a, b].map(color => color.map(v => v / 255)
    .map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)).sort((p, q) => p - q);
  return (high + 0.05) / (low + 0.05);
}

/** Texts and their neighbours: nothing leaves the picture and nothing overlaps */
function expectTidy(all: Mark[], what: string): void {
  const boxes = texts(all).map(m => ({ text: m.text, left: m.x, right: m.x + m.width, top: m.y - 0.72 * m.height, bottom: m.y }));
  for (const [i, a] of boxes.entries()) {
    const isInside = a.left >= 0 && a.right <= page.width && a.top >= 0 && a.bottom <= page.height;
    if (!isInside) throw new Error(`${what}: ${a.text} leaves the picture`);
    for (const b of boxes.slice(i + 1)) {
      const overlaps = a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
      if (overlaps) throw new Error(`${what}: ${a.text} overlaps ${b.text}`);
    }
  }
}

describe('every text, in a narrow, a usual and a wide font', () => {
  it.each([0.5, 0.66, 0.8])('has its own place inside the picture: letters %f wide', letterWidth => {
    RecordingContext.letterWidth = letterWidth;
    for (const phrase of Object.keys(TITLE_PHRASES)) {
      state.titlePhrase = Number(phrase);
      expectTidy(marks(), TITLE_PHRASES[state.titlePhrase]);
    }
    state.viewMode = ViewMode.GalacticChart;
    state.subsystemDamage.fill(2);
    [state.chartEnergy, state.chartTargets, state.starDate] = [999, 4, 9999];
    expectTidy(marks(), 'chart');
    state.viewMode = ViewMode.Front;
    for (const reason of ['complete', 'aborted', 'destroyed', 'energy'] as const) {
      for (const rankName of new Set(RANK_NAMES)) {
        for (const hasHelp of [false, true]) {
          Object.assign(state, { isGameOver: true, endScreenFrames: 99, missionResult: { reason, rankName, classNumber: 5, totalScore: 0 } });
          options.isHelpOpen = hasHelp;
          options.hasGamepad = true;
          expectTidy(marks(), `${reason} ${rankName}`);
        }
      }
    }
    for (const isHelpOpen of [false, true]) {
      options.isHelpOpen = isHelpOpen;
      for (const level of LEVEL_NAMES.keys()) {
        page.context.marks = [];
        renderer.renderTitle({ level, step: 0, graphics: 'classic', godMode: false });
        expectTidy(page.context.marks, `title ${level}`);
      }
    }
  });
});

describe('title and status bar', () => {
  it('show the same values as classic graphics', () => {
    Object.assign(state, { titlePhrase: 0x75, velocityLo: 43, killCount: 27, energyHi: 0x12, energyLo: 0x34, plTracked: 1 });
    state.trackedPosition = { x: coordFromSigned(-0x1000), y: coordFromSigned(0x800), z: coordFromSigned(0x7FFF) };
    const all = words();
    for (const value of ['REDALERT', 'V16', 'K27', 'E1234', 'T1', 'θ−', 'φ+', 'R+']) expect(all).toContain(value);
    state.isTrackCompOn = true;
    expect(words()).toContain('C1');
  });

  it('give every readout its classic colours', () => {
    const [mint, pink, orange] = [5, 6, 7].map(i => rgba(PFCOLORTAB[i]));
    state.plTracked = 1;
    const all = texts();
    for (const [label, color, valueColor] of [['V', mint, mint], ['K', pink, pink], ['E', orange, orange], ['T', mint, mint],
      ['θ', mint, mint], ['φ', pink, mint], ['R', orange, mint]]) {
      const at = all.findIndex(m => m.text === label);
      expect([all[at].style, all[at + 1].style], label).toEqual([color, valueColor]);
    }
  });

  it('can be read on every bar, also while it changes its colour, and so can the chart', () => {
    const bars = [0x90, 0x44, 0x26].map(atariColorToRGB);
    const { context } = page;
    const ctx = context as unknown as CanvasRenderingContext2D;
    state.titlePhrase = 0x75;
    for (const [from, to] of [[0, 1], [0, 2], [1, 2]]) {
      for (let part = 0; part <= 1.001; part += 0.05) {
        const bar = bars[from].map((v, i) => v + (bars[to][i] - v) * part) as RGB;
        const what = `bar ${bar.map(Math.round)}`;
        context.marks = [];
        drawTitleBar(ctx, state, bar);
        drawStatusBar(ctx, state, bar);
        new ChartView().draw(ctx, state, { column: 0, row: 0 }, { column: 0, row: 0 }, 0, bar);
        const all = texts(context.marks);
        expect(all.length).toBeGreaterThan(40);
        for (const m of all) expect(contrast(rgbOf(m.style), bar), `${m.text} on ${what}`).toBeGreaterThanOrEqual(4.45); // Rounding
        const lines = context.marks.filter(m => m.kind === 'rect' && Math.min(m.width, m.height) < 5);
        expect(lines).toHaveLength(15 + 7 + 4);
        // All lines are lighter than the bar, or all are darker
        expect(new Set(lines.map(m => Math.sign(sum(rgbOf(m.style)) - sum(bar)))).size, `lines on ${what}`).toBe(1);
        for (const m of lines) expect(contrast(rgbOf(m.style), bar), `grid on ${what}`).toBeGreaterThanOrEqual(1.85);
        for (const m of lines.slice(-4)) expect(contrast(rgbOf(m.style), bar), `frame on ${what}`).toBeGreaterThanOrEqual(4.45);
      }
    }
  });

  it('keep digits in their place while they change', () => {
    const digits = (energyLo: number) => {
      state.energyLo = energyLo;
      return texts().filter(m => /^\d$/.test(m.text!)).map(m => Math.round(m.x + m.width / 2));
    };
    expect(digits(0x11)).toEqual(digits(0x88));
  });

  it('turn to the warning colours of classic graphics, with a fade', () => {
    const bar = () => marks().filter(m => m.kind === 'rect' && Math.round(m.height / LINE) === 16).map(m => m.style);
    step(20);
    expect(bar()).toEqual([rgba(PFCOLORTAB[9]), rgba(PFCOLORTAB[9])]);
    Object.assign(state, { drainShields: 8, shieldsColor: 0 });
    bar();
    step(3);
    expect(bar()[0]).not.toBe(rgba(PFCOLORTAB[9]));
    expect(bar()[0]).not.toBe(rgba(0x26));
    for (let n = 0; n < 12; n++) { step(); bar(); }
    expect(bar()).toEqual([rgba(0x26), rgba(0x26)]);
  });

  it.each(['classic', 'modern'])('flash at most three times a second in %s graphics, while damaged shields fail', mode => {
    const seen: string[] = [];
    for (let n = 0; n < 600; n++) {
      Object.assign(state, { drainShields: 8, shieldsColor: n % 4 < 2 ? 0 : 0xA0 });
      step();
      seen.push(mode === 'modern' ? String(marks().filter(m => m.kind === 'rect').pop()!.style) : String(classic.panelColor(state)));
      if (mode === 'classic') classic.render(state);
    }
    // In modern graphics a change takes some steps: count the arrivals at a colour
    const isArrival = (c: string, i: number) => i > 0 && c !== seen[i - 1] && (mode === 'classic' || [rgba(0x26), rgba(0x90)].includes(c));
    const arrivals = seen.flatMap((c, i) => (isArrival(c, i) ? [i] : []));
    expect(arrivals.length).toBeGreaterThan(5);
    for (const start of arrivals) expect(arrivals.filter(i => i >= start && i < start + 60).length).toBeLessThanOrEqual(6);
  });
});

describe('fades', () => {
  it('are completed during a pause', () => {
    state.viewMode = ViewMode.LongRangeScan;
    for (let n = 0; n < 20; n++) { step(); marks(); }
    state.viewMode = ViewMode.Front;
    step(2);
    marks();
    state.isPaused = true;
    for (let n = 0; n < 30; n++) { state.frame++; marks(); }
    expect(marks()[0].style).toBe(rgba(0));
  });
});

describe('crosshairs and attack computer', () => {
  /** Thin lines in the space view */
  const lines = () => marks().filter(m => m.kind === 'rect' && Math.min(m.width, m.height) < 6);
  beforeEach(() => { state.drainAttComp = 2; });

  it('are where the classic ones are, in thin whole pixels', () => {
    const [left, right] = lines();
    expect(left.x / COLUMN).toBeCloseTo(69.5, 0);
    expect(right.x / COLUMN).toBeCloseTo(91.5, 0);
    expect(left.y / LINE).toBeCloseTo(16 + 101, 0);
    expect(left.width / COLUMN).toBeCloseTo(14.4, 0);
    for (const line of lines()) {
      for (const edge of [line.x - line.width / 2, line.y - line.height / 2, line.width, line.height]) expect(edge % 1).toBeCloseTo(0);
    }
    expect(lines()).toHaveLength(16);
    state.viewMode = ViewMode.Aft;
    expect(lines()).toHaveLength(2);
  });

  it('have frames whose sides meet in the corners, in windows of every size', () => {
    for (let innerHeight = 300; innerHeight < 1300; innerHeight += 37) {
      ({ page } = stubPage({ innerWidth: 2560, innerHeight }));
      renderer = new ModernRenderer(new ScreenGeometry(page as unknown as HTMLCanvasElement), classic, motion, options);
      const frames = lines().slice(4, 12); // After the crosshairs: top, bottom, left and right of both frames
      for (const [top, bottom, left, right] of [frames.slice(0, 4), frames.slice(4)]) {
        const edges = (m: Mark) => ({ x1: m.x - m.width / 2, x2: m.x + m.width / 2, y1: m.y - m.height / 2, y2: m.y + m.height / 2 });
        const [t, b, l, r] = [top, bottom, left, right].map(edges);
        expect([t.x1, t.x2, t.y1, b.x1, b.x2, b.y2], `height ${innerHeight}`).toEqual([l.x1, r.x2, l.y1, l.x1, r.x2, r.y2]);
        expect([l.y2, r.y1]).toEqual([b.y2, t.y1]);
      }
    }
  });

  it('go when the computer is off or destroyed, but not when it is damaged', () => {
    state.subsystemDamage[SubSystem.Computer] = 1;
    expect(lines()).toHaveLength(16);
    state.subsystemDamage[SubSystem.Computer] = 2;
    expect(lines()).toEqual([]);
    state.subsystemDamage[SubSystem.Computer] = 0;
    state.drainAttComp = 0;
    expect(lines()).toEqual([]);
  });

  it('are behind a ship, but in front of a starbase', () => {
    const isLineFirst = () => {
      const all = marks();
      return all.findIndex(m => m.kind === 'rect' && m.width < 6) < all.findIndex(m => m.kind === 'shape');
    };
    put(0, 0, 500, ShapeType.ZylonFighter);
    step();
    expect(isLineFirst()).toBe(true);
    state.isStarbaseSector = true;
    expect(isLineFirst()).toBe(false);
    state.viewMode = ViewMode.Aft;
    put(0, 0, -500, ShapeType.ZylonFighter);
    step();
    expect(marks().findIndex(m => m.kind === 'rect' && m.height < 6)).toBeLessThan(marks().findIndex(m => m.kind === 'shape'));
  });

  it('move the blip evenly, and never let it flicker while there is a target', () => {
    const blip = () => marks().filter(m => m.kind === 'shape').map(m => m.x / COLUMN);
    // As updateAttackComputer() does it: a row in each of 5 steps, then 5 steps at rest, then anew
    const seen: number[] = [];
    for (let n = 0; n < 44; n++) {
      const cycle = n % 11;
      state.blipColumn = n < 11 ? 125 : 136;
      state.blipCycle = cycle;
      state.blipRowsShown = Math.min(cycle, 5);
      state.blipRow = 77 + state.blipRowsShown;
      step();
      expect(blip(), `step ${n}`).toHaveLength(1);
      seen.push(blip()[0]);
    }
    expect(seen[10]).toBeCloseTo(128);
    expect(seen[43]).toBeCloseTo(139);
    for (let n = 1; n < seen.length; n++) expect(Math.abs(seen[n] - seen[n - 1])).toBeLessThan(1.1);
    Object.assign(state, { blipCycle: 5, blipRowsShown: 0 }); // As clearAttackComputer()
    expect(blip()).toEqual([]);
  });

  it('light up a pair of marks for each part of the lock-on', () => {
    const context = page.context as unknown as { quadraticCurveTo: () => void };
    const corners = vi.spyOn(context, 'quadraticCurveTo');
    const count = (markers: number) => { corners.mockClear(); state.lockOnMarkers = markers; marks(); return corners.mock.calls.length; };
    const none = count(0);
    expect([LOCK_ON.x, LOCK_ON.x | LOCK_ON.y, 7].map(m => (count(m) - none) / 4)).toEqual([2, 4, 6]);
  });
});

describe('Galactic Chart', () => {
  beforeEach(() => {
    state.viewMode = ViewMode.GalacticChart;
    state.chartMap.fill(0);
  });
  const icons = () => marks().filter(m => m.kind === 'shape');
  const sectorOf = (m: Mark) => (Math.floor((m.x / COLUMN - 16) / 8)) + 16 * Math.floor((m.y / LINE - 32) / 16);

  it('shows starbases and the size of groups in their sectors', () => {
    const contents: [number, number, number][] = [[0, 1, 2], [15, 2, 2], [40, 3, 3], [112, 4, 4], [127, 5, 1]];
    for (const [sector, content] of contents) state.chartMap[sector] = content;
    const all = icons();
    expect(all).toHaveLength(12);
    for (const [sector, , count] of contents) expect(all.filter(m => sectorOf(m) === sector), `sector ${sector}`).toHaveLength(count);
    const sizes = [112, 127].map(sector => all.find(m => sectorOf(m) === sector)!.source);
    expect(sizes[0]).not.toBe(sizes[1]);
  });

  it('keeps the ships of a group closer together than two groups', () => {
    [state.chartMap[20], state.chartMap[21]] = [4, 4];
    const edges = icons().filter(m => m.y < Math.min(...icons().map(i => i.y)) + 1)
      .sort((p, q) => p.x - q.x).map(m => [m.x - m.width / 2, m.x + m.width / 2]);
    const [inside, between] = [edges[1][0] - edges[0][1], edges[2][0] - edges[1][1]];
    expect(inside).toBeGreaterThan(0);
    expect(between).toBeGreaterThan(2 * inside);
  });

  it('shows the old contents while the radio is out, as the chart map does', () => {
    state.galaxyMap[3] = 4;
    expect(icons()).toEqual([]);
  });

  it('shows all values', () => {
    Object.assign(state, { chartEnergy: 14, chartTargets: 3, starDate: 107 });
    const all = words();
    for (const value of ['WARPENERGY0140', 'TARGETS3', 'STARDATE01.07', 'DCPESCLR']) expect(all).toContain(value);
  });

  it('tells working, damaged and destroyed systems apart, and all can be read', () => {
    [0, 1, 2, 0, 1, 2].forEach((damage, i) => { state.subsystemDamage[i] = damage; });
    // The box of a letter is the last path that is filled or outlined before it
    const boxes = new Map<number, { how: string; style: string }>();
    const { context } = page;
    const [fill, stroke] = [context.fill, context.stroke];
    const note = (how: string, style: unknown) => boxes.set(context.marks.length, { how, style: String(style) });
    for (const color of [0x90, 0x44, 0x26]) {
      const background = atariColorToRGB(color);
      boxes.clear();
      context.marks = [];
      context.fill = function (this: typeof context, path) { if (!path) note('filled', this.fillStyle); fill.call(this, path); };
      context.stroke = function (this: typeof context) { stroke.call(this); note('outlined', this.strokeStyle); };
      new ChartView().draw(context as unknown as CanvasRenderingContext2D, state, { column: 0, row: 0 }, { column: 0, row: 0 }, 0, background);
      Object.assign(context, { fill, stroke });
      const letters = texts(context.marks).slice(-6);
      expect(letters.map(m => m.text).join('')).toBe('PESCLR');
      const looks = letters.map(letter => ({ letter: String(letter.style), box: boxes.get(context.marks.indexOf(letter)) }));
      expect(looks.map(l => l.box?.how)).toEqual([undefined, 'outlined', 'filled', undefined, 'outlined', 'filled']);
      for (const { letter, box } of looks) {
        const behind = box?.how === 'filled' ? rgbOf(box.style) : background;
        expect(contrast(rgbOf(letter), behind), `${letter} on ${behind}`).toBeGreaterThanOrEqual(4.5);
        if (box) expect(contrast(rgbOf(box.style), background)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('leaves room between the icons and the lines', () => {
    [state.chartMap[20], state.chartMap[21], state.chartMap[22]] = [5, 4, 2];
    for (const icon of icons()) {
      const column = icon.x / COLUMN % 8;
      expect(column - icon.width / COLUMN / 2).toBeGreaterThan(0.4);
      expect(column + icon.width / COLUMN / 2).toBeLessThan(7.6);
    }
  });

  it('moves the markers smoothly, except to a new place', () => {
    const target = (alpha: number) => marks(alpha).filter(m => m.kind === 'line')[0].x / COLUMN;
    state.warpArrivalColumn = 40;
    step(2);
    const start = target(1);
    state.warpArrivalColumn = 41;
    step();
    expect([target(0), target(0.5), target(1)].map(x => x - start)).toEqual([expect.closeTo(0), expect.closeTo(0.5), expect.closeTo(1)]);
    state.warpArrivalColumn = 120;
    step();
    expect(target(0) - start).toBeCloseTo(80);
  });

  it('pulses the sector of our ship gently', () => {
    const opacities = Array.from({ length: 200 }, () => {
      step();
      return marks().find(m => m.kind === 'rect' && Math.abs(m.width / COLUMN - 8) < 0.5 && Math.abs(m.height / LINE - 16) < 0.5)!.opacity;
    });
    expect(Math.max(...opacities) - Math.min(...opacities)).toBeGreaterThan(0.1);
    for (let n = 1; n < 200; n++) expect(Math.abs(opacities[n] - opacities[n - 1])).toBeLessThan(0.02);
  });
});

describe('Long-Range Scan', () => {
  const blips = () => marks().filter(m => m.kind === 'dot').map(m => ({ x: m.x / COLUMN, y: m.y / LINE - 16, opacity: m.opacity, width: m.width / LINE }));
  beforeEach(() => { state.viewMode = ViewMode.LongRangeScan; });

  it('shows ships and stars where classic graphics show them', () => {
    for (let i = 1; i < 17; i++) put(i, 0, 0); // Out of sight: right at our ship
    for (const [x, z] of [[4000, 6000], [-20_000, 15_000], [60_000, -30_000], [-300, -300]]) {
      put(0, x, z, ShapeType.ZylonFighter);
      motion.reset();
      step();
      const place = scanPosition(state, 0)!;
      const nearest = blips().filter(b => b.width > 3)[0];
      expect(Math.abs(nearest.x - (place.column + 0.5)), `${x},${z}`).toBeLessThan(1);
      expect(Math.abs(nearest.y - (place.row * 2 + 1)), `${x},${z}`).toBeLessThan(2.1);
    }
    put(0, 0, 40_000);
    motion.reset();
    step();
    expect(blips().filter(b => b.width > 3)).toEqual([]);
  });

  it('shows the true and the false place alike while damaged, both faint and without flicker', () => {
    for (let i = 1; i < 17; i++) put(i, 0, -60_000); // Beyond the scan
    put(0, 6000, 10_000, ShapeType.ZylonFighter);
    step(20);
    const ships = () => blips().filter(b => b.width > 3);
    const [honest] = ships();
    expect(honest.opacity).toBe(1);
    state.subsystemDamage[SubSystem.SectorScan] = 1;
    for (let n = 0; n < 100; n++) {
      step();
      const [first, second, ...others] = ships();
      expect(others).toEqual([]);
      expect([first.opacity, second.opacity]).toEqual([0.5, 0.5]);
      expect([first.x, second.x]).toEqual([honest.x, honest.x].map(x => expect.closeTo(x)));
      expect([first.y, second.y].sort((p, q) => p - q)).toEqual([honest.y, 194 - honest.y - 2].map(y => expect.closeTo(y, 0)));
    }
  });

  it('shows only our ship when destroyed, and not even that without the computer', () => {
    put(0, 0, 10_000, ShapeType.ZylonFighter);
    step();
    state.subsystemDamage[SubSystem.SectorScan] = 2;
    expect(blips()).toEqual([]);
    expect(marks().filter(m => m.kind === 'shape')).toHaveLength(1);
    state.subsystemDamage[SubSystem.Computer] = 2;
    expect(marks().filter(m => m.kind === 'shape')).toEqual([]);
  });
});

describe('end screen', () => {
  it('names the outcome and the rank, and offers to go on once that is possible', () => {
    Object.assign(state, { isGameOver: true, endScreenFrames: 0, missionResult: { reason: 'aborted', rankName: 'ACE', classNumber: 3, totalScore: 0 } });
    for (const text of ['MISSIONABORTED', 'NEWRANKIS', 'ACE', 'CLASS3']) expect(words()).toContain(text);
    expect(words()).not.toContain('CONTINUE');
    state.endScreenFrames = 99;
    expect(words()).toContain('SPACECONTINUE');
  });
});

describe('pause', () => {
  it('says PAUSED in the middle, over a dimmed view', () => {
    expect(words()).not.toContain('PAUSED');
    state.isPaused = true;
    const all = marks();
    const letters = texts(all).slice(-6);
    expect(letters.map(m => m.text).join('')).toBe('PAUSED');
    expect((letters[0].x + letters[5].x + letters[5].width) / 2).toBeCloseTo(page.width / 2, 0);
    expect(all.some(m => m.style === 'rgba(0,0,0,0.35)' && m.width > page.width - 2)).toBe(true);
  });

  it('says it above the Galactic Chart, which stays as it is', () => {
    state.viewMode = ViewMode.GalacticChart;
    const before = marks();
    state.isPaused = true;
    const all = marks();
    expect(all.slice(0, before.length)).toEqual(before);
    const letters = all.slice(before.length);
    expect(letters.map(m => m.text).join('')).toBe('PAUSED');
    for (const m of letters) {
      expect(m.y - 0.72 * m.height).toBeGreaterThan(16 * LINE);
      expect(m.y).toBeLessThan(32 * LINE);
    }
  });
});

describe('title screen', () => {
  it('ends with the credit for the original, then the port and its author', () => {
    page.context.marks = [];
    renderer.renderTitle({ level: 0, step: 0, graphics: 'modern', godMode: false });
    expect(words(page.context.marks)).toMatch(/ORIGINAL:D\.NEUBAUER·ATARI1979TYPESCRIPTPORT·MARKMACKELPRANG$/);
  });

  it('names the level and lists the keys for graphics and help', () => {
    page.context.marks = [];
    renderer.renderTitle({ level: 2, step: 0, graphics: 'modern', godMode: false });
    for (const text of ['STARRAIDERS', 'WARRIOR', 'SPACESTART', 'VGRAPHICS:MODERN', '?F1HELP', 'ATARI1979']) {
      expect(words(page.context.marks)).toContain(text);
    }
  });
});

describe('help', () => {
  const ALL = (['title', 'mission', 'end'] as HelpScreen[]).flatMap(s => [false, true].map(pad => [s, pad] as const));
  const inside = (m: Mark, p: HelpPanel) => m.x >= p.left * COLUMN && m.x + m.width <= (p.left + p.width) * COLUMN + 0.5 &&
    m.y <= (p.top + p.height) * LINE && m.y - 0.72 * m.height >= p.top * LINE;

  it.each(ALL)('lists every key, inside its panels: %s, gamepad %s', (screen, hasGamepad) => {
    Object.assign(options, { isHelpOpen: true, hasGamepad });
    if (screen === 'end') Object.assign(state, { isGameOver: true, missionResult: { reason: 'aborted', rankName: 'ACE', classNumber: 1, totalScore: 0 } });
    page.context.marks = [];
    if (screen === 'title') renderer.renderTitle({ level: 0, step: 0, graphics: 'modern', godMode: false });
    else renderer.render(state, 1, state.frame + 1);
    const all = texts(page.context.marks);
    const panels = helpPanels(screen, hasGamepad);
    for (const { lines } of helpGroups(screen, hasGamepad)) {
      for (const line of lines) {
        const { action, longAction } = line;
        for (const text of [keysOf(line), screen === 'title' ? longAction ?? action : action]) {
          expect(all.some(m => m.text === text && panels.some(p => inside(m, p))), text).toBe(true);
        }
      }
    }
  });

  it.each([false, true])('stands in the middle of the title screen: gamepad %s', pad => {
    const panels = helpPanels('title', pad);
    const [top, bottom] = [Math.min(...panels.map(p => p.top)), Math.max(...panels.map(p => p.top + p.height))];
    expect(top).toBeCloseTo(SCREEN_HEIGHT - bottom);
    expect(top).toBeGreaterThan(0);
  });

  it('leaves free what a player looks at during a mission', () => {
    // In columns and lines: crosshairs and all around them, the Attack Computer, both bars
    const free = [[62, 16, 99, 208], [119, 156, 149, 190], [0, 0, 160, 16], [0, 208, 160, SCREEN_HEIGHT]];
    for (const p of [false, true].flatMap(pad => helpPanels('mission', pad))) {
      expect(p.left).toBeGreaterThanOrEqual(0);
      expect(p.left + p.width).toBeLessThanOrEqual(PF_WIDTH);
      for (const [left, top, right, bottom] of free) {
        expect(p.left < right && left < p.left + p.width && p.top < bottom && top < p.top + p.height, `${left},${top}`).toBe(false);
      }
    }
  });

  it('lets the game show through, and can be read over all of its colours', () => {
    options.isHelpOpen = true;
    const [r, g, b, opacity] = /rgba\((.*)\)/.exec(String(panelStyle()))![1].split(',').map(Number);
    expect(opacity).toBeLessThan(0.8);
    for (const color of [0, 0xA0, 0x42, 0x52, 0x24, 0x90, 0x26, 0x44]) {
      const behind = atariColorToRGB(color).map((c, i) => c * (1 - opacity) + [r, g, b][i] * opacity);
      for (const m of texts().filter(m => m.x < 33 * COLUMN && m.y > 20 * LINE && m.y < 200 * LINE)) {
        expect(contrast(rgbOf(m.style), behind), `${m.text} on ${color}`).toBeGreaterThan(4.5);
      }
    }
  });

  it.each([false, true])('covers neither the grid nor the values of the chart, and lists every key: gamepad %s', pad => {
    state.viewMode = ViewMode.GalacticChart;
    const before = marks().length;
    Object.assign(options, { isHelpOpen: true, hasGamepad: pad });
    const added = marks().slice(before);
    expect(added.length).toBeGreaterThan(20);
    for (const m of added) {
      expect(m.y - m.height, m.text).toBeGreaterThan(202 * LINE); // The star date ends at 201
      expect(m.y).toBeLessThanOrEqual(SCREEN_HEIGHT * LINE);
      expect(m.x).toBeGreaterThanOrEqual(0);
      expect(m.x + m.width).toBeLessThanOrEqual(PF_WIDTH * COLUMN);
    }
    const labels = added.filter(m => m.kind === 'text');
    expect(labels.map(m => m.text)).toEqual(chartHelp(pad).flatMap(l => [keysOf(l), l.action]));
    labels.forEach((m, i) => {
      const next = labels[i + 1];
      if (next?.y === m.y) expect(m.x + m.width, m.text).toBeLessThan(next.x);
    });
  });

  it('draws a wide font smaller, so that all keys stay on the strip below the chart', () => {
    state.viewMode = ViewMode.GalacticChart;
    const normal = RecordingContext.letterWidth;
    const sizes = [normal, 1].map(letterWidth => {
      RecordingContext.letterWidth = letterWidth;
      Object.assign(options, { isHelpOpen: false, hasGamepad: true });
      const before = marks().length;
      options.isHelpOpen = true;
      const labels = marks().slice(before).filter(m => m.kind === 'text');
      expect(Math.max(...labels.map(m => m.x + m.width))).toBeLessThanOrEqual((CHART_PANEL.left + CHART_PANEL.width) * COLUMN);
      return labels[0].height;
    });
    RecordingContext.letterWidth = normal;
    expect(sizes[1]).toBeLessThan(sizes[0]);
  });

  /** Fill style of the first panel, which is set when its path is filled */
  function panelStyle(): unknown {
    const styles: unknown[] = [];
    const { context } = page;
    const fill = context.fill.bind(context);
    context.fill = path => { if (!path) styles.push(context.fillStyle); fill(path); };
    marks();
    context.fill = fill;
    return styles.pop();
  }
});
