import { afterEach, describe, it, expect, vi } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { CompositeRenderer } from '../../src/display/CompositeRenderer';
import { DisplayOptions } from '../../src/display/DisplayOptions';
import { drawTitleBar } from '../../src/display/modern/Bars';
import { drawTitleScreen } from '../../src/display/modern/Screens';
import { fakeScreen, stubPage } from '../helpers/RecordingCanvas';
import { romCharBitmap } from '../../src/data/RomCharset';
import { CHARSET } from '../../src/data/CharacterSet';
import { PLSHAPOFFTAB, PLSHAPCOLORTAB, PLSHAPBRITTAB, shapeLines } from '../../src/data/ShapeMetadata';
import { PLSHAP1TAB, PLSHAP2TAB } from '../../src/data/ShapeTables';
import { PANELTXTTAB } from '../../src/data/PanelLayout';
import { TITLE_PHRASES } from '../../src/data/PhraseTable';
import { atariColorToRGB } from '../../src/display/AtariPalette';
import { PFCOLORTAB } from '../../src/data/ColorTables';
import { PF_WIDTH, SCREEN_HEIGHT, PF_Y_OFFSET, PANEL_Y_OFFSET, TITLE_HEIGHT, PANEL_HEIGHT } from '../../src/constants';

describe('Screen Layout Constants', () => {
  it('screen height = title + playfield + panel', () => {
    expect(SCREEN_HEIGHT).toBe(224);
    expect(PF_Y_OFFSET).toBe(16);
    expect(PANEL_Y_OFFSET).toBe(208);
    expect(PF_Y_OFFSET).toBe(TITLE_HEIGHT);
    expect(PANEL_Y_OFFSET + PANEL_HEIGHT).toBe(SCREEN_HEIGHT);
  });

  it('playfield fits between title and panel', () => {
    const pfHeight = PANEL_Y_OFFSET - PF_Y_OFFSET;
    expect(pfHeight).toBe(192); // 96 GR7 rows of 2 lines
  });
});

describe('ROM Charset', () => {
  it('returns 8 bytes per character', () => {
    const bitmap = romCharBitmap(0x41); // 'A'
    expect(bitmap.length).toBe(8);
  });

  it('space is all zeros', () => {
    const bitmap = romCharBitmap(0x20);
    expect(bitmap.every(b => b === 0)).toBe(true);
  });

  it('A-Z all have non-zero pixels', () => {
    for (let c = 0x41; c <= 0x5A; c++) {
      const bitmap = romCharBitmap(c);
      const hasPixels = bitmap.some(b => b !== 0);
      expect(hasPixels, `char ${String.fromCharCode(c)} should have pixels`).toBe(true);
    }
  });

  it('0-9 all have non-zero pixels', () => {
    for (let c = 0x30; c <= 0x39; c++) {
      const bitmap = romCharBitmap(c);
      const hasPixels = bitmap.some(b => b !== 0);
      expect(hasPixels, `digit ${String.fromCharCode(c)} should have pixels`).toBe(true);
    }
  });

  it('unknown character returns space', () => {
    const bitmap = romCharBitmap(0xFF);
    expect(bitmap.every(b => b === 0)).toBe(true);
  });
});

describe('Custom Charset', () => {
  it('has 31 characters', () => {
    expect(CHARSET.length).toBe(31);
  });

  it('each character is 8 bytes', () => {
    for (let i = 0; i < CHARSET.length; i++) {
      expect(CHARSET[i].length, `char ${i}`).toBe(8);
    }
  });

  it('space (index 10) is all zeros', () => {
    expect(CHARSET[10].every(b => b === 0)).toBe(true);
  });

  it('digit 0 (index 0) has non-zero pixels', () => {
    expect(CHARSET[0].some(b => b !== 0)).toBe(true);
  });
});

describe('Shape Metadata', () => {
  it('all shape offsets are within table bounds', () => {
    for (let type = 0; type < PLSHAPOFFTAB.length; type++) {
      for (let cell = 0; cell < 8; cell++) {
        const offset = PLSHAPOFFTAB[type][cell];
        const height = shapeLines(type, cell);

        // Check shape data is accessible
        const table = [true, false, false, true, false, true, true, false, false, true][type]
          ? PLSHAP1TAB : PLSHAP2TAB;
        expect(offset + height - 1, `type ${type} cell ${cell}`).toBeLessThan(table.length);
      }
    }
  });

  it('brightness table has 16 entries', () => {
    expect(PLSHAPBRITTAB.length).toBe(16);
  });

  it('color table has 10 entries', () => {
    expect(PLSHAPCOLORTAB.length).toBe(10);
  });
});

describe('Panel Layout', () => {
  it('has 40 entries (2 rows × 20 chars)', () => {
    expect(PANELTXTTAB.length).toBe(40);
  });

  it('all character indices are within custom charset bounds', () => {
    for (let i = 0; i < PANELTXTTAB.length; i++) {
      const charIdx = PANELTXTTAB[i] & 0x3F;
      expect(charIdx, `entry ${i}`).toBeLessThan(CHARSET.length);
    }
  });
});

describe('Atari Palette', () => {
  it('DLI background is dark blue', () => {
    const [r, g, b] = atariColorToRGB(PFCOLORTAB[9]); // BGRCOLORDLI = 0x90
    // Hue 9 = Light Blue area, low luminance
    expect(r).toBeLessThan(g);
    expect(g).toBeLessThan(b); // Blue-dominant
  });

  it('all PFCOLORTAB entries produce valid RGB', () => {
    for (let i = 0; i < PFCOLORTAB.length; i++) {
      const [r, g, b] = atariColorToRGB(PFCOLORTAB[i]);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(255);
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThanOrEqual(255);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThanOrEqual(255);
    }
  });
});

describe('Title Phrases', () => {
  it('common phrases are defined', () => {
    expect(TITLE_PHRASES[0x01]).toBe('ATTACK COMPUTER ON');
    expect(TITLE_PHRASES[0x07]).toBe('SHIELDS ON');
    expect(TITLE_PHRASES[0x75]).toBe('RED ALERT');
  });

  it('all phrase texts fit in 20 chars', () => {
    for (const [, text] of Object.entries(TITLE_PHRASES)) {
      expect(text.length, `"${text}"`).toBeLessThanOrEqual(20);
    }
  });
});

describe('GOD marker', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Lit pixels, that differ from the bar, in the right end of the title rows */
  function rightEndPixels(pixel: (column: number, line: number) => number[]): number {
    const bar = pixel(0, 0).join();
    let count = 0;
    for (let line = 0; line < TITLE_HEIGHT; line++) {
      for (let column = PF_WIDTH - 24; column < PF_WIDTH; column++) if (pixel(column, line).join() !== bar) count++;
    }
    return count;
  }

  it('classic: the title row has extra lit pixels at the right end with god on', () => {
    const counts = [false, true].map(god => {
      const { screen, pixel } = fakeScreen();
      const state = new GameState();
      state.reset();
      state.titlePhrase = 0;
      state.godMode = god;
      new CompositeRenderer(screen, new DisplayOptions()).render(state);
      return rightEndPixels(pixel);
    });
    expect(counts[0]).toBe(0);
    expect(counts[1]).toBeGreaterThan(10);
  });

  it('classic: gives way to a phrase that reaches its slots, and only then', () => {
    /** The title rows with god on equal those with god off: no marker */
    const isHidden = (phrase: number) => {
      const shown = [false, true].map(god => {
        const { screen, pixel } = fakeScreen();
        const state = new GameState();
        state.reset();
        state.titlePhrase = phrase;
        state.godMode = god;
        new CompositeRenderer(screen, new DisplayOptions()).render(state);
        const rows: string[] = [];
        for (let line = 0; line < TITLE_HEIGHT; line++) for (let c = 0; c < PF_WIDTH; c++) rows.push(pixel(c, line).join());
        return rows.join('|');
      });
      return shown[0] === shown[1];
    };
    expect(TITLE_PHRASES[0x67]).toBe('COMPUTER DAMAGED'); // 16 letters: one slot into the marker
    expect(isHidden(0x67)).toBe(true);
    expect(isHidden(0x75)).toBe(false); // RED ALERT
    for (const [phrase, text] of Object.entries(TITLE_PHRASES)) {
      expect(isHidden(Number(phrase)), text).toBe(text.length >= 16);
    }
  });

  it('classic: the title screen shows it too', () => {
    const counts = [false, true].map(godMode => {
      const { screen, pixel } = fakeScreen();
      new CompositeRenderer(screen, new DisplayOptions()).renderTitle({ level: 0, step: 0, graphics: 'classic', godMode });
      return rightEndPixels(pixel);
    });
    expect(counts[0]).toBe(0);
    expect(counts[1]).toBeGreaterThan(10);
  });

  it('modern: drawTitleBar and the title screen write GOD with god on only', () => {
    const { page } = stubPage({ innerWidth: 1280, innerHeight: 2000 });
    const ctx = page.context as unknown as CanvasRenderingContext2D;
    const state = new GameState();
    state.reset();
    // Spaced letters are drawn one by one
    const gods = () => page.context.marks.filter(m => m.kind === 'text').map(m => m.text).join('').split('GOD').slice(1);
    for (const god of [false, true]) {
      state.godMode = god;
      page.context.marks = [];
      drawTitleBar(ctx, state, atariColorToRGB(PFCOLORTAB[9]));
      expect(gods(), `bar, god ${god}`).toHaveLength(god ? 1 : 0);
      page.context.marks = [];
      drawTitleScreen(ctx, { level: 0, step: 0, graphics: 'modern', godMode: god });
      expect(gods(), `title, god ${god}`).toHaveLength(god ? 1 : 0);
    }
  });
});
