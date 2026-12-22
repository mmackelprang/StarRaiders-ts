import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawText, loadFont, textWidth } from '../../../src/display/modern/Text';
import { Mark, RecordingContext, recordingCanvas } from '../../helpers/RecordingCanvas';

const COLOR: [number, number, number] = [1, 2, 3];
/** 160x224 columns and lines at 2 pixels per line */
const SCALE = 2;
const COLUMN = SCALE * 12 / 7;

afterEach(() => {
  vi.unstubAllGlobals();
  RecordingContext.letterWidth = 0.66;
});

function draw(text: string, x: number, y: number, style: Partial<Parameters<typeof drawText>[4]> = {}): Mark[] {
  const { context } = recordingCanvas(549, 448);
  context.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  drawText(context as unknown as CanvasRenderingContext2D, text, x, y, { size: 8, color: COLOR, ...style });
  return context.marks;
}

const right = (marks: Mark[]) => Math.max(...marks.map(m => m.x + m.width));

describe('text', () => {
  it('stands at its column, with the middle of its capitals at the scan line', () => {
    const [mark] = draw('ABC', 20, 50);
    expect(mark.x).toBeCloseTo(20 * COLUMN);
    expect(mark.y).toBe(50 * SCALE + 8); // The baseline, half a capital below
    expect(mark.style).toBe('rgba(1,2,3,1)');
    expect(draw('', 20, 50)).toEqual([]);
  });

  it('is centred or ends at the column if asked', () => {
    const [centered] = draw('ABC', 80, 50, { align: 'center' });
    expect(centered.x + centered.width / 2).toBeCloseTo(80 * COLUMN);
    expect(right(draw('ABC', 80, 50, { align: 'right' }))).toBeCloseTo(80 * COLUMN);
    expect(right(draw('A 12', 80, 50, { align: 'right', isReadout: true }))).toBeCloseTo(80 * COLUMN);
  });

  it.each([0.5, 0.66, 1.2])('is never wider than its limit, in a font with letters %f wide', letterWidth => {
    RecordingContext.letterWidth = letterWidth;
    for (const style of [{}, { spacing: 0.1 }, { isReadout: true }]) {
      const marks = draw('STARBASE SURROUNDED', 10, 50, { ...style, maxWidth: 40 });
      expect(right(marks) - marks[0].x).toBeLessThanOrEqual(40 * COLUMN + 1e-6);
      expect(new Set(marks.map(m => m.height)).size).toBe(1); // Smaller, not squeezed
    }
    const [short] = draw('A', 10, 50, { maxWidth: 40 });
    expect(short.height).toBeCloseTo(8 / 0.727 * SCALE);
  });

  it('gives all digits and signs the same width in a readout', () => {
    const places = (text: string) => draw(text, 10, 50, { isReadout: true }).map(m => m.x + m.width / 2);
    expect(places('+000').map((x, i) => x - places('-111')[i])).toEqual([0, 0, 0, 0].map(() => expect.closeTo(0)));
    expect(draw('-5', 10, 50, { isReadout: true })[0].text).toBe('−'); // As wide as a plus
    expect(draw('+∞  ', 10, 50, { isReadout: true }).map(m => m.text)).toEqual(['+', '∞']);
  });

  it('knows its width beforehand', () => {
    const { context } = recordingCanvas();
    for (const style of [{}, { spacing: 0.2 }, { isReadout: true }]) {
      const marks = draw('K 00', 10, 50, style);
      expect(textWidth(context as unknown as CanvasRenderingContext2D, 'K 00', { size: 8, color: COLOR, ...style }) * COLUMN)
        .toBeCloseTo(right(marks) - marks[0].x);
    }
  });
});

describe('the font', () => {
  it('comes from our own files', () => {
    const requested: string[] = [];
    vi.stubGlobal('FontFace', class {
      constructor(_family: string, source: string) { requested.push(source); }
      load = () => Promise.resolve(this);
    });
    vi.stubGlobal('document', { fonts: { add() {} } });
    loadFont();
    expect(requested).toHaveLength(2);
    for (const [i, file] of ['Inter-Medium.woff2', 'Inter-Bold.woff2'].entries()) {
      expect(requested[i]).toContain(file);
      expect(requested[i]).not.toMatch(/https?:|"\/\//);
    }
  });

  it('may be missing, or impossible to load', async () => {
    vi.stubGlobal('FontFace', undefined);
    expect(loadFont).not.toThrow();
    let tries = 0;
    // Not a vi.fn(), which would handle the rejection itself
    vi.stubGlobal('FontFace', class { load() { tries++; return Promise.reject(new Error('NetworkError')); } });
    vi.stubGlobal('document', { fonts: { add() {} } });
    loadFont();
    await new Promise(done => setTimeout(done)); // An unhandled rejection would fail the run
    expect(tries).toBe(2);
  });
});
