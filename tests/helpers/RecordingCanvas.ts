import { vi } from 'vitest';
import { PF_WIDTH } from '../../src/constants';
import { ScreenGeometry } from '../../src/display/ScreenGeometry';

type Matrix = [sx: number, sy: number, x: number, y: number];

/** Something drawn, in canvas pixels. A `dot` is a filled arc, a `shape` a filled Path2D */
export interface Mark {
  kind: 'dot' | 'shape' | 'rect' | 'image' | 'line' | 'text';
  /** Middle; for a line its start */
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  style: unknown;
  source?: unknown;
  /** For kind 'text'. x is its left edge and y its baseline */
  text?: string;
  font?: string;
}

const PASSIVE = ['beginPath', 'closePath', 'clip', 'rect', 'ellipse', 'quadraticCurveTo'];

/** Records what is drawn on a canvas, and refuses numbers that a browser would refuse or ignore */
export class RecordingContext {
  marks: Mark[] = [];
  /** RGBA of the last putImageData */
  pixels = new Uint8ClampedArray(0);
  fillStyle: unknown = '#000';
  strokeStyle: unknown = '#000';
  globalAlpha = 1;
  lineWidth = 1;
  font = '10px sans-serif';
  /** Width of a letter per font size, except for the narrow ones */
  static letterWidth = 0.66;
  private matrix: Matrix = [1, 1, 0, 0];
  private stack: Matrix[] = [];
  private arcs: [number, number, number][] = [];
  private points: [number, number][] = [];

  constructor(readonly canvas: { width: number; height: number }) {
    for (const name of PASSIVE) Object.assign(this, { [name]: (...n: unknown[]) => { check(name, n); if (name === 'beginPath') { this.arcs = []; this.points = []; } } });
  }

  private mark(kind: Mark['kind'], x: number, y: number, width: number, height: number, style: unknown, source?: unknown): void {
    const [sx, sy, dx, dy] = this.matrix;
    const alpha = /^rgba\(.*,([\d.e-]+)\)$/.exec(String(style))?.[1] ?? 1;
    this.marks.push({ kind, x: x * sx + dx, y: y * sy + dy, width: width * sx, height: height * sy, opacity: this.globalAlpha * Number(alpha), style, source });
  }

  getTransform() { const [a, d, e, f] = this.matrix; return { a, b: 0, c: 0, d, e, f }; }
  private fontSize(): number { return Number(/([\d.]+)px/.exec(this.font)![1]); }
  measureText(text: string): { width: number } {
    const widths = Array.from(text, char => ('1I .:'.includes(char) ? 0.6 : 1) * RecordingContext.letterWidth * this.fontSize());
    return { width: widths.reduce((sum, w) => sum + w, 0) };
  }
  fillText(text: string, x: number, y: number): void {
    check('fillText', [x, y, this.fontSize()]);
    this.mark('text', x, y, this.measureText(text).width, this.fontSize(), this.fillStyle);
    Object.assign(this.marks[this.marks.length - 1], { text, font: this.font });
  }
  save(): void { this.stack.push([...this.matrix]); }
  restore(): void { this.matrix = this.stack.pop()!; }
  setTransform(a: number, _b: number, _c: number, d: number, e: number, f: number): void { check('setTransform', [a, d, e, f]); this.matrix = [a, d, e, f]; }
  translate(x: number, y: number): void { check('translate', [x, y]); const m = this.matrix; m[2] += x * m[0]; m[3] += y * m[1]; }
  scale(x: number, y: number): void { check('scale', [x, y]); this.matrix[0] *= x; this.matrix[1] *= y; }
  arc(x: number, y: number, radius: number): void { check('arc', [x, y, radius]); if (radius < 0) throw new Error('arc: negative radius'); this.arcs.push([x, y, radius]); }
  moveTo(x: number, y: number): void { check('moveTo', [x, y]); this.points.push([x, y]); }
  lineTo(x: number, y: number): void { check('lineTo', [x, y]); }
  /** RGB in the 160x224 buffer */
  pixel(column: number, line: number): number[] {
    const i = (line * PF_WIDTH + column) * 4;
    return Array.from(this.pixels.slice(i, i + 3));
  }
  stroke(): void { for (const [x, y] of this.points) this.mark('line', x, y, 0, 0, this.strokeStyle); }
  fillRect(x: number, y: number, w: number, h: number): void { check('fillRect', [x, y, w, h]); this.mark('rect', x + w / 2, y + h / 2, w, h, this.fillStyle); }
  fill(path?: RecordingPath): void {
    if (path) this.mark('shape', 0, 0, path.width, path.height, this.fillStyle, path);
    for (const [x, y, r] of path ? [] : this.arcs) this.mark('dot', x, y, 2 * r, 2 * r, this.fillStyle);
  }
  drawImage(source: unknown, x: number, y: number, w: number, h: number): void { check('drawImage', [x, y, w, h]); this.mark('image', x + w / 2, y + h / 2, w, h, null, source); }

  createImageData = (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
  putImageData = (image: ImageData) => { this.pixels = image.data.slice(); };
  createLinearGradient = (...n: number[]) => gradient('linear', n);
  createRadialGradient = (...n: number[]) => gradient('radial', n);
}

class RecordingPath {
  private xs: number[] = [];
  private ys: number[] = [];
  moveTo(x: number, y: number): void { this.xs.push(x); this.ys.push(y); }
  lineTo(x: number, y: number): void { this.moveTo(x, y); }
  quadraticCurveTo(_cx: number, _cy: number, x: number, y: number): void { this.moveTo(x, y); }
  closePath(): void {}
  get width(): number { return Math.max(...this.xs) - Math.min(...this.xs); }
  get height(): number { return Math.max(...this.ys) - Math.min(...this.ys); }
}

function check(name: string, values: unknown[]): void {
  if (values.some(v => typeof v === 'number' && !Number.isFinite(v))) throw new Error(`${name}(${values})`);
}

function gradient(kind: string, numbers: number[]) {
  check(kind, numbers);
  const stops: [number, string][] = [];
  const addColorStop = (at: number, color: string) => {
    if (!(at >= 0 && at <= 1)) throw new Error(`color stop at ${at}`);
    stops.push([at, color]);
  };
  return { stops, addColorStop };
}

export interface RecordingCanvas {
  width: number;
  height: number;
  style: Record<string, string>;
  context: RecordingContext;
  getContext(): RecordingContext;
}

export function recordingCanvas(width = 300, height = 150): RecordingCanvas {
  const canvas = { width, height, style: {}, getContext: () => canvas.context } as unknown as RecordingCanvas;
  canvas.context = new RecordingContext(canvas);
  return canvas;
}

/** Stand-ins for the page. Returns the canvas on the page and those created since */
export function stubPage(size: { innerWidth: number; innerHeight: number; devicePixelRatio?: number }) {
  const page = recordingCanvas();
  const created: RecordingCanvas[] = [];
  const createElement = () => { created.push(recordingCanvas()); return created[created.length - 1]; };
  const win = Object.assign(new EventTarget(), { devicePixelRatio: 1, ...size });
  const doc = Object.assign(new EventTarget(), { hidden: false, getElementById: () => page, createElement, fonts: { add() {} } });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('location', { search: '' });
  vi.stubGlobal('Path2D', RecordingPath);
  return { page, created, win, doc };
}

/** A screen that keeps the classic picture and shows it nowhere */
export function fakeScreen() {
  const ctx = recordingCanvas().context;
  const screen = { ctx, showBuffer() {} } as unknown as ScreenGeometry;
  return { screen, pixel: (column: number, line: number) => ctx.pixel(column, line) };
}
