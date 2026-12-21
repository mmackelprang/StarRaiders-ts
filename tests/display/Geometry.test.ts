import { beforeEach, describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { initExplosion } from '../../src/game/Combat';
import { placeStarbaseWings } from '../../src/game/Docking';
import { PlayerRenderer } from '../../src/display/PlayerRenderer';
import { PlayfieldRenderer } from '../../src/display/PlayfieldRenderer';
import { LongRangeScanRenderer } from '../../src/display/LongRangeScanRenderer';
import { GalacticChartRenderer } from '../../src/display/GalacticChartRenderer';
import { pictureSize } from '../../src/display/ScreenGeometry';
import { PLSHAP1TAB, PLSHAP2TAB } from '../../src/data/ShapeTables';
import { PLSHAPOFFTAB, SHAPE_USES_TABLE1 } from '../../src/data/ShapeMetadata';
import {
  PF_HEIGHT, PF_LINES, PF_WIDTH, PF_Y_OFFSET, PANEL_HEIGHT, PANEL_Y_OFFSET, SCREEN_HEIGHT, TITLE_HEIGHT,
} from '../../src/constants';
import { ShapeType, ViewMode } from '../../src/types';

let state: GameState;

beforeEach(() => {
  state = new GameState();
  state.reset();
  state.pixelColumn.fill(-1);
  state.pixelRow.fill(-1);
});

function blankImage(height = PF_LINES): ImageData {
  return { data: new Uint8ClampedArray(PF_WIDTH * height * 4), width: PF_WIDTH, height } as unknown as ImageData;
}

/** Lines on which anything is brighter than black, in the given columns */
function litLines(image: ImageData, fromCol = 0, toCol = PF_WIDTH - 1): number[] {
  const lines: number[] = [];
  for (let line = 0; line < image.height; line++) {
    for (let col = fromCol; col <= toCol; col++) {
      const i = (line * PF_WIDTH + col) * 4;
      if (image.data[i] + image.data[i + 1] + image.data[i + 2] > 0) {
        lines.push(line);
        break;
      }
    }
  }
  return lines;
}

const range = (from: number, count: number) => Array.from({ length: count }, (_, i) => from + i);

/** Put a shape in view and draw it. Shape cell 0 is the nearest */
function drawShape(shape: ShapeType, cell: number, row: number): ImageData {
  state.shapeType[1] = shape;
  state.obj.zHi[1] = cell * 2;
  state.pixelColumn[1] = 80;
  state.pixelRow[1] = row;
  const image = blankImage();
  new PlayerRenderer().renderPlayers(state, image, 0);
  return image;
}

describe('picture layout', () => {
  it('has a 192-line space view, two lines for each of its 96 rows', () => {
    expect(PF_HEIGHT).toBe(96);
    expect(PF_LINES).toBe(192);
    expect(PF_Y_OFFSET).toBe(TITLE_HEIGHT);
    expect(PANEL_Y_OFFSET).toBe(PF_Y_OFFSET + PF_LINES);
    expect(SCREEN_HEIGHT).toBe(PANEL_Y_OFFSET + PANEL_HEIGHT);
    expect(SCREEN_HEIGHT).toBe(224);
  });
});

describe('stars and scan blips are two lines tall', () => {
  it.each([0, 47, 95])('a star at row %i fills both of its lines', row => {
    const image = blankImage();
    const playfield = new PlayfieldRenderer();
    playfield.drawPixel(80, row, 0);
    playfield.renderToImageData(image, 0);
    expect(litLines(image)).toEqual([2 * row, 2 * row + 1]);
    expect(litLines(image, 0, 79)).toEqual([]);
    expect(litLines(image, 81)).toEqual([]);
  });

  it('a scan blip and our ship on the scan do too (asm lines 10630-10643)', () => {
    state.viewMode = ViewMode.LongRangeScan;
    state.maxSpaceObjIndex = 5;
    const image = blankImage();
    new LongRangeScanRenderer().render(state, image, 0, [255, 255, 255], [255, 255, 255]);
    expect(litLines(image, 80, 80).slice(0, 10)).toEqual(range(96, 10));
    expect(litLines(image, 78, 78)).toEqual(range(102, 4));

    state.obj.xSign[5] = 1;
    state.obj.xHi[5] = 0x40;
    state.obj.zSign[5] = 1;
    state.obj.zHi[5] = 0x40;
    const withBlip = blankImage();
    new LongRangeScanRenderer().render(state, withBlip, 0, [255, 255, 255], [255, 255, 255]);
    const lines = litLines(withBlip, 90);
    expect(lines.length).toBe(2);
    expect(lines[0] % 2).toBe(0);
  });
});

describe('ship shapes are one line per shape byte', () => {
  /**
   * Lines of each shape cell as drawn in the ROM's comments, asm lines 10978-11154.
   * The ROM's copy loop (asm lines 3279-3290) ends with BPL, so it copies one byte more
   * than PLSHAPHEIGHTTAB says.
   */
  const ROM_LINES: [string, ShapeType, number[]][] = [
    ['photon torpedo', ShapeType.PhotonTorpedo, [16, 14, 12, 10, 8, 6, 2, 2]],
    ['Zylon fighter', ShapeType.ZylonFighter, [12, 8, 6, 6, 4, 4, 2, 2]],
    ['starbase centre', ShapeType.StarbaseCenter, [16, 15, 13, 10, 8, 5, 3, 2]],
    ['transfer vessel', ShapeType.TransferVessel, [16, 14, 11, 9, 5, 4, 2, 2]],
    ['Zylon cruiser', ShapeType.ZylonCruiser, [9, 8, 7, 6, 4, 3, 2, 2]],
    ['Zylon basestar', ShapeType.ZylonBasestar, [10, 10, 7, 7, 5, 4, 2, 2]],
  ];

  for (const [name, shape, heights] of ROM_LINES) {
    it(`draws every byte of the ${name}, centred on its row`, () => {
      heights.forEach((height, cell) => {
        const image = drawShape(shape, cell, 40);
        const top = 2 * 40 + 1 - (height >> 1);
        const table = SHAPE_USES_TABLE1[shape] ? PLSHAP1TAB : PLSHAP2TAB;
        const bytes = range(PLSHAPOFFTAB[shape][cell], height).map(i => table[i]);
        const expected = range(top, height).filter((_, i) => bytes[i] !== 0);
        expect(litLines(image), `cell ${cell}`).toEqual(expected);
      });
    });
  }

  it('cuts a shape off at the edges of the space view', () => {
    expect(litLines(drawShape(ShapeType.PhotonTorpedo, 0, 0))).toEqual(range(0, 9));
    expect(litLines(drawShape(ShapeType.PhotonTorpedo, 0, 95))).toEqual(range(183, 9));
  });
});

describe('starbase', () => {
  /** Wing lines per shape cell: one more than PLSHAPHEIGHTTAB, or blank at offset 0 */
  const WING_LINES = [10, 9, 6, 3, 1, 0, 0, 0];

  it('keeps its wings 4 lines below the top of its centre (asm lines 3712-3715)', () => {
    state.isStarbaseSector = true;
    state.shapeType[0] = ShapeType.StarbaseLeft;
    state.shapeType[1] = ShapeType.StarbaseRight;
    state.shapeType[2] = ShapeType.StarbaseCenter;
    [16, 15, 13, 10, 8, 5, 3, 2].forEach((height, cell) => {
      state.obj.zHi[2] = cell * 2;
      state.pixelColumn[2] = 80;
      state.pixelRow[2] = 40;
      placeStarbaseWings(state);
      const image = blankImage();
      new PlayerRenderer().renderPlayers(state, image, 0);
      const top = 81 - (height >> 1);
      expect(litLines(image, 68, 75), `left, cell ${cell}`).toEqual(range(top + 4, WING_LINES[cell]));
      expect(litLines(image, 84, 91), `right, cell ${cell}`).toEqual(range(top + 4, WING_LINES[cell]));
    });
  });
});

describe('explosion', () => {
  it('starts as large as a near ship: 16 lines, 8 rows (asm lines 5895-5897)', () => {
    const rows = new Set<number>();
    for (let n = 0; n < 20; n++) {
      state.pixelColumn[0] = 80;
      state.pixelRow[0] = 40;
      initExplosion(state, 0);
      for (let i = 17; i <= 48; i++) rows.add(state.pixelRow[i]);
    }
    expect([...rows].sort((a, b) => a - b)).toEqual(range(36, 8));
  });
});

describe('Galactic Chart', () => {
  it('has sectors 16 lines tall and text 8 lines tall (display list, asm lines 2731-2748)', () => {
    state.viewMode = ViewMode.GalacticChart;
    state.galaxyMap.fill(0);
    const image = blankImage();
    new GalacticChartRenderer().render(state, image, 0);
    const color = (line: number, col: number) => image.data[(line * PF_WIDTH + col) * 4];
    const background = color(0, 0);
    // Column 20 is inside the first sector, clear of its left border
    const borders = range(0, 144).filter(line => color(line, 20) !== background);
    expect(borders).toEqual(range(0, 9).flatMap(n => [16 * n + 14, 16 * n + 15]));

    const textLines = range(144, PF_LINES - 144)
      .filter(line => range(0, PF_WIDTH).some(col => color(line, col) !== background));
    expect(textLines[textLines.length - 1] - textLines[0]).toBeLessThan(24);
  });
});

describe('size on the page', () => {
  const WINDOWS = [
    [1366, 650], [1920, 1080], [1280, 720], [400, 900], [1000, 200], [200, 600], [100, 100],
  ];
  const CASES = WINDOWS.flatMap(([w, h]) => [1, 1.25, 2].map(ratio => [w, h, ratio]));

  it('fills the height of a 1366x650 window', () => {
    expect(pictureSize(1366, 650, 1)).toEqual({
      cssWidth: 795, cssHeight: 650, canvasWidth: 5 * 160, canvasHeight: 3 * 224,
    });
  });

  it('does not enlarge further when the size on screen is a whole multiple', () => {
    expect(pictureSize(4000, 448, 2)).toMatchObject({ cssHeight: 448, canvasHeight: 4 * 224 });
  });

  it.each(CASES)('touches two edges of a %ix%i window at pixel ratio %f, in its proper shape', (w, h, ratio) => {
    const { cssWidth, cssHeight } = pictureSize(w, h, ratio);
    expect(cssWidth).toBeLessThanOrEqual(w + 1e-6);
    expect(cssHeight).toBeLessThanOrEqual(h + 1e-6);
    expect(Math.min(w - cssWidth, h - cssHeight)).toBeLessThan(1 / ratio);
    // Each side is rounded down to a device pixel
    expect(Math.abs(cssWidth - cssHeight * (160 * 12 / 7) / 224)).toBeLessThanOrEqual(1.3 / ratio);
  });

  it.each(CASES)('covers every device pixel of a %ix%i window at pixel ratio %f from whole steps', (w, h, ratio) => {
    const size = pictureSize(w, h, ratio);
    for (const [canvas, css, native] of [
      [size.canvasWidth, size.cssWidth, 160], [size.canvasHeight, size.cssHeight, 224],
    ]) {
      const device = css * ratio;
      expect(device).toBeCloseTo(Math.round(device), 6);
      expect(canvas % native).toBe(0);
      expect(canvas).toBeGreaterThanOrEqual(Math.round(device));
      expect(canvas - native).toBeLessThan(Math.round(device));
    }
  });
});
