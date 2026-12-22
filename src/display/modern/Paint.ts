/** Tools that all parts of modern graphics draw with. Everything is in scan lines, see ModernRenderer */

import { PIXEL_ASPECT } from '../../constants';
import { PFCOLORTAB } from '../../data/ColorTables';
import { atariColorToRGB } from '../AtariPalette';
import { Outline } from './Shapes';

export type RGB = [number, number, number];

export const WHITE: RGB = [255, 255, 255];
export const BLACK: RGB = [0, 0, 0];

/** The colours of classic graphics, by what they look like */
export const COLORS = {
  /** Lines, crosshairs and far stars */
  line: atariColorToRGB(PFCOLORTAB[0]),
  /** Marks and the blip of the Attack Computer */
  mark: atariColorToRGB(PFCOLORTAB[1]),
  light: atariColorToRGB(PFCOLORTAB[2]),
  mint: atariColorToRGB(PFCOLORTAB[5]),
  pink: atariColorToRGB(PFCOLORTAB[6]),
  orange: atariColorToRGB(PFCOLORTAB[7]),
  lightPink: atariColorToRGB(PFCOLORTAB[8]),
  /** Title and status bar */
  bar: atariColorToRGB(PFCOLORTAB[9]),
} as const;

export const css = (color: RGB, opacity = 1) => `rgba(${color.map(Math.round).join()},${opacity})`;
export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
export const mix = (a: RGB, b: RGB, part: number): RGB =>
  [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * part)) as RGB;
/** Palette colour with a brightness between the 8 steps of the palette (0 to 15) */
export function paletteColor(hue: number, brightness: number): RGB {
  const step = clamp(brightness, 0, 14) / 2;
  const from = Math.floor(step);
  return mix(atariColorToRGB(hue | from * 2), atariColorToRGB(hue | Math.min(7, from + 1) * 2), step - from);
}

/** Relative luminance, 0 to 1, as WCAG defines it */
function luminance(color: RGB): number {
  const [r, g, b] = color.map(c => (c <= 10.31 ? c / 3294.6 : ((c / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast of two colours, 1 to 21. Text is easy to read from 4.5 on */
export function contrast(a: RGB, b: RGB): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

export const TEXT_CONTRAST = 4.5;

/**
 * The colour itself where it stands out enough from the background, or else the nearest shade of
 * it that does: lighter, or darker where even white would not do. One of the two always does.
 */
export function readable(color: RGB, background: RGB, minimum = TEXT_CONTRAST): RGB {
  if (contrast(color, background) >= minimum) return color;
  const goal = contrast(WHITE, background) >= minimum ? WHITE : BLACK;
  for (let part = 0.05; part < 1; part += 0.05) {
    const shade = mix(color, goal, part);
    if (contrast(shade, background) >= minimum) return shade;
  }
  return goal;
}

/** Between the background and the readable shade of a colour, as faint as the contrast allows */
export function faint(color: RGB, background: RGB, contrastWanted: number): RGB {
  const strong = readable(color, background);
  for (let part = 0.05; part < 1; part += 0.05) {
    const shade = mix(background, strong, part);
    if (contrast(shade, background) >= contrastWanted) return shade;
  }
  return strong;
}

/** 0 to 1 and back, once in `period` game steps */
export const pulse = (time: number, period: number) => 0.5 - 0.5 * Math.cos(time / period * 2 * Math.PI);

/** Fill a rectangle whose edges lie on whole canvas pixels, at least one pixel wide: thin lines stay sharp */
export function fillSharp(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number): void {
  const { a, d, e, f } = ctx.getTransform();
  const [w, h] = [Math.max(1, Math.round(width * a)), Math.max(1, Math.round(height * d))];
  // From the middle, so that lines that cross or mirror each other stay in line
  const left = Math.round((x + width / 2) * a + e - w / 2);
  const top = Math.round((y + height / 2) * d + f - h / 2);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillRect(left, top, w, h);
  ctx.restore();
}

/** The outline of a rectangle in whole canvas pixels. The coordinates are the middle of the lines */
export function strokeSharp(ctx: CanvasRenderingContext2D, left: number, top: number, right: number, bottom: number, thickness: number): void {
  const { a, d, e, f } = ctx.getTransform();
  const line = Math.max(1, Math.round(thickness * d));
  // Each edge is rounded once, so that all sides meet in the corners
  const [x1, x2] = [left, right].map(x => Math.round(x * a + e - line / 2));
  const [y1, y2] = [top, bottom].map(y => Math.round(y * d + f - line / 2));
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (const y of [y1, y2]) ctx.fillRect(x1, y, x2 - x1 + line, line);
  for (const x of [x1, x2]) ctx.fillRect(x, y1, line, y2 - y1 + line);
  ctx.restore();
}

/** Add a rectangle with round corners to the path */
export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number): void {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

const paths = new WeakMap<Outline, Path2D>();

/** The outline in lines, in both directions */
export function outlinePath(outline: Outline): Path2D {
  let path = paths.get(outline);
  if (path) return path;
  path = new Path2D();
  for (const [n, edge] of outline.edges.entries()) {
    if (edge.length === 4) path.quadraticCurveTo(edge[0] * PIXEL_ASPECT, edge[1], edge[2] * PIXEL_ASPECT, edge[3]);
    else if (n === 0) path.moveTo(edge[0] * PIXEL_ASPECT, edge[1]);
    else path.lineTo(edge[0] * PIXEL_ASPECT, edge[1]);
  }
  path.closePath();
  paths.set(outline, path);
  return path;
}

/** Fill an outline in one colour, with its middle at a place and `size` times its natural size */
export function fillIcon(ctx: CanvasRenderingContext2D, outline: Outline, x: number, y: number, size: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.fill(outlinePath(outline));
  ctx.restore();
}

/** Soft light, from a picture made once per colour because gradients are slow to make */
export class Glows {
  private readonly pictures = new Map<string, HTMLCanvasElement>();

  draw(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: RGB, opacity: number): void {
    // Few distinct colours are enough for a glow
    const [r, g, b] = color.map(c => Math.min(255, Math.round(c / 32) * 32)) as RGB;
    const key = `${r},${g},${b}`;
    let picture = this.pictures.get(key);
    if (!picture) {
      picture = document.createElement('canvas');
      picture.width = picture.height = 128;
      const glowCtx = picture.getContext('2d')!;
      const light = glowCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
      light.addColorStop(0, `rgba(${key},0.9)`);
      light.addColorStop(0.4, `rgba(${key},0.4)`);
      light.addColorStop(1, `rgba(${key},0)`);
      glowCtx.fillStyle = light;
      glowCtx.fillRect(0, 0, 128, 128);
      this.pictures.set(key, picture);
    }
    ctx.globalAlpha = opacity;
    ctx.drawImage(picture, x - radius, y - radius, 2 * radius, 2 * radius);
    ctx.globalAlpha = 1;
  }
}
