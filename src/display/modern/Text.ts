/**
 * Text of modern graphics: Inter, or the system's sans-serif until it is loaded or if it
 * cannot be. Texts are measured when drawn, so either font fits.
 */

import boldUrl from '../../assets/fonts/Inter-Bold.woff2';
import mediumUrl from '../../assets/fonts/Inter-Medium.woff2';
import { PIXEL_ASPECT } from '../../constants';
import { css, RGB } from './Paint';

const FAMILY = 'Inter, "Segoe UI", system-ui, Roboto, "Helvetica Neue", Arial, sans-serif';
/** Height of capitals per font size in Inter. Common sans-serif fonts are close to it */
const CAPITAL_HEIGHT = 0.727;
/** These all take the width of a zero, so that a readout stays still while it changes */
const EQUAL_WIDTH = /[0-9+\-∞]/;

export interface TextStyle {
  /** Height of a capital letter, in scan lines */
  size: number;
  color: RGB;
  opacity?: number;
  weight?: 500 | 700;
  align?: 'left' | 'center' | 'right';
  /** In columns. A longer text is drawn smaller */
  maxWidth?: number;
  /** Extra space between letters, as a part of the font size */
  spacing?: number;
  /** For readouts: digits and signs of equal width, and spaces as wide as a digit */
  isReadout?: boolean;
}

/** Start loading the font. The game does not wait for it, and never fails without it */
export function loadFont(): void {
  if (typeof FontFace === 'undefined') return;
  for (const [weight, url] of [['500', mediumUrl], ['700', boldUrl]]) {
    const face = new FontFace('Inter', `url("${url}") format("woff2")`, { weight });
    document.fonts.add(face);
    face.load().catch(() => {}); // The fallback stays
  }
}

/** A text ready to be drawn, in units of `fontSize` */
interface Run { text: string; x: number }

function layOut(ctx: CanvasRenderingContext2D, text: string, fontSize: number, style: TextStyle) {
  const { weight = 500, spacing = 0, isReadout = false } = style;
  ctx.font = `${weight} ${fontSize}px ${FAMILY}`;
  const gap = spacing * fontSize;
  if (!isReadout && gap === 0) return { runs: [{ text, x: 0 }], width: ctx.measureText(text).width };

  const zero = ctx.measureText('0').width;
  const runs: Run[] = [];
  let x = 0;
  for (const char of text) {
    const isCell = isReadout && (EQUAL_WIDTH.test(char) || char === ' ');
    const width = ctx.measureText(char === '-' ? '−' : char).width;
    // Infinity is wider than a digit, and always has a space behind it
    const inset = isCell ? Math.max(0, (zero - width) / 2) : 0;
    if (char !== ' ') runs.push({ text: isCell && char === '-' ? '−' : char, x: x + inset });
    x += (isCell ? zero : width) + gap;
  }
  return { runs, width: Math.max(0, x - gap) };
}

/** Width in columns that drawText() will use */
export function textWidth(ctx: CanvasRenderingContext2D, text: string, style: TextStyle): number {
  ctx.save();
  // Measured large, because browsers round the widths of small letters
  const width = layOut(ctx, text, 100, style).width / 100 * style.size / CAPITAL_HEIGHT / PIXEL_ASPECT;
  ctx.restore();
  return Math.min(width, style.maxWidth ?? Infinity);
}

/**
 * Draw one line of text.
 *
 * @param ctx With a transform from scan lines to the canvas
 * @param x Column of the start, middle or end of the text, as `style.align` says
 * @param y Scan line of the middle of the capital letters
 */
export function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, style: TextStyle): void {
  if (text === '') return;
  const { a, d, e, f } = ctx.getTransform();
  ctx.save();
  // In canvas pixels, where the browser places letters best. The two scales differ by less than a pixel
  // over the whole picture, so letters keep their shape
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  let fontSize = style.size / CAPITAL_HEIGHT * d;
  let { runs, width } = layOut(ctx, text, fontSize, style);
  const limit = (style.maxWidth ?? Infinity) * PIXEL_ASPECT * a;
  if (width > limit) {
    fontSize *= limit / width * 0.995; // Rounding must not make it too wide again
    ({ runs, width } = layOut(ctx, text, fontSize, style));
  }
  const part = { left: 0, center: 0.5, right: 1 }[style.align ?? 'left'];
  const left = x * PIXEL_ASPECT * a + e - part * width;
  const baseline = Math.round(y * d + f + fontSize * CAPITAL_HEIGHT / 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = css(style.color, style.opacity);
  for (const run of runs) ctx.fillText(run.text, left + run.x, baseline);
  ctx.restore();
}
