/**
 * Screen geometry — maps native Atari resolution to the page.
 *
 * Native: 160×224 (title line, 96 rows of GR7 playfield at 2 scan lines each, 2-row control panel)
 * Pixel aspect ratio: ~12:7 (NTSC Atari pixels are wider than tall)
 *
 * The picture fills the window, so an Atari pixel is rarely a whole number of screen pixels.
 * To keep the pixels even, the 160×224 buffer is enlarged in whole steps to at least the size
 * on screen, and that is scaled down smoothly.
 */

import { PF_WIDTH, SCREEN_HEIGHT, PIXEL_ASPECT } from '../constants';

export interface PictureSize {
  /** Size on screen in device pixels */
  width: number;
  height: number;
  /** The smallest whole multiples of 160 and 224 that are at least that size */
  enlargedWidth: number;
  enlargedHeight: number;
}

/** The largest picture in its proper shape that fits a window (in CSS pixels) */
export function pictureSize(windowWidth: number, windowHeight: number, pixelRatio: number): PictureSize {
  const shapeWidth = PF_WIDTH * PIXEL_ASPECT;
  const fit = Math.min(windowWidth / shapeWidth, windowHeight / SCREEN_HEIGHT) * pixelRatio;
  // The small allowance keeps e.g. 649.9999999 from losing a pixel
  const width = Math.max(1, Math.floor(shapeWidth * fit + 1e-6));
  const height = Math.max(1, Math.floor(SCREEN_HEIGHT * fit + 1e-6));
  return {
    width,
    height,
    enlargedWidth: Math.ceil(width / PF_WIDTH) * PF_WIDTH,
    enlargedHeight: Math.ceil(height / SCREEN_HEIGHT) * SCREEN_HEIGHT,
  };
}

export class ScreenGeometry {
  /** Drawing context of the canvas on the page, in device pixels */
  readonly pageCtx: CanvasRenderingContext2D;
  /** Drawing context of the 160×224 buffer. Call showBuffer() to put it on the page */
  readonly ctx: CanvasRenderingContext2D;
  /** Device pixels per scan line */
  pixelsPerLine = 1;
  /** The buffer enlarged in whole steps */
  private readonly enlarged: CanvasRenderingContext2D;
  private pixelRatio = 1;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.pageCtx = canvas.getContext('2d', { alpha: false })!;
    this.enlarged = document.createElement('canvas').getContext('2d')!;
    const buffer = document.createElement('canvas');
    buffer.width = PF_WIDTH;
    buffer.height = SCREEN_HEIGHT;
    this.ctx = buffer.getContext('2d')!;
    this.resize();
  }

  /** Fit the picture to the window */
  resize(): void {
    this.pixelRatio = window.devicePixelRatio || 1;
    const size = pictureSize(window.innerWidth, window.innerHeight, this.pixelRatio);
    this.pixelsPerLine = size.height / SCREEN_HEIGHT;
    this.canvas.width = size.width;
    this.canvas.height = size.height;
    this.enlarged.canvas.width = size.enlargedWidth;
    this.enlarged.canvas.height = size.enlargedHeight;

    // Centred on a whole device pixel, or the browser would blur the picture
    const { style } = this.canvas;
    const middle = (space: number, used: number) =>
      `${Math.max(0, Math.floor((space * this.pixelRatio - used) / 2)) / this.pixelRatio}px`;
    style.width = `${size.width / this.pixelRatio}px`;
    style.height = `${size.height / this.pixelRatio}px`;
    style.left = middle(window.innerWidth, size.width);
    style.top = middle(window.innerHeight, size.height);
    this.showBuffer(); // Setting the size cleared the canvas
  }

  /** Follow a change of pixel density without a change of size, as on another monitor */
  checkDensity(): void {
    if ((window.devicePixelRatio || 1) !== this.pixelRatio) this.resize();
  }

  /** Put the buffer on the page, over what is there where the buffer is transparent */
  showBuffer(): void {
    const { enlarged, pageCtx } = this;
    enlarged.imageSmoothingEnabled = false; // Reset whenever the canvas size changes
    enlarged.globalCompositeOperation = 'copy';
    enlarged.drawImage(this.ctx.canvas, 0, 0, enlarged.canvas.width, enlarged.canvas.height);
    pageCtx.setTransform(1, 0, 0, 1, 0, 0);
    pageCtx.imageSmoothingEnabled = true;
    pageCtx.drawImage(enlarged.canvas, 0, 0, this.canvas.width, this.canvas.height);
  }
}
