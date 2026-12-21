/**
 * Screen geometry — maps native Atari resolution to the page.
 *
 * Native: 160×224 (title line, 96 rows of GR7 playfield at 2 scan lines each, 2-row control panel)
 * Pixel aspect ratio: ~12:7 (NTSC Atari pixels are wider than tall)
 *
 * The picture fills the window, so an Atari pixel is rarely a whole number of screen pixels.
 * To keep the pixels even, the 160×224 buffer is enlarged in whole steps to at least the size
 * on screen, and the browser scales that canvas down smoothly.
 */

import { PF_WIDTH, SCREEN_HEIGHT, PIXEL_ASPECT } from '../constants';

export interface PictureSize {
  /** Size on the page in CSS pixels, a whole number of device pixels */
  cssWidth: number;
  cssHeight: number;
  /** Canvas size: a whole multiple of 160×224, at least the size in device pixels */
  canvasWidth: number;
  canvasHeight: number;
}

/** The largest picture in its proper shape that fits a window (in CSS pixels) */
export function pictureSize(windowWidth: number, windowHeight: number, pixelRatio: number): PictureSize {
  const shapeWidth = PF_WIDTH * PIXEL_ASPECT;
  const fit = Math.min(windowWidth / shapeWidth, windowHeight / SCREEN_HEIGHT) * pixelRatio;
  // The small allowance keeps e.g. 649.9999999 from losing a pixel
  const width = Math.max(1, Math.floor(shapeWidth * fit + 1e-6));
  const height = Math.max(1, Math.floor(SCREEN_HEIGHT * fit + 1e-6));
  return {
    cssWidth: width / pixelRatio,
    cssHeight: height / pixelRatio,
    canvasWidth: Math.ceil(width / PF_WIDTH) * PF_WIDTH,
    canvasHeight: Math.ceil(height / SCREEN_HEIGHT) * SCREEN_HEIGHT,
  };
}

export class ScreenGeometry {
  /** Canvas on the page */
  readonly canvas: HTMLCanvasElement;
  /** Drawing context of the 160×224 buffer. Call present() to show what was drawn */
  readonly ctx: CanvasRenderingContext2D;
  private readonly pageCtx: CanvasRenderingContext2D;
  private pixelRatio = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.pageCtx = canvas.getContext('2d', { alpha: false })!;
    const buffer = document.createElement('canvas');
    buffer.width = PF_WIDTH;
    buffer.height = SCREEN_HEIGHT;
    this.ctx = buffer.getContext('2d', { alpha: false })!;
    this.resize();
  }

  /** Fit the picture to the window */
  resize(): void {
    this.pixelRatio = window.devicePixelRatio || 1;
    const size = pictureSize(window.innerWidth, window.innerHeight, this.pixelRatio);
    this.canvas.width = size.canvasWidth;
    this.canvas.height = size.canvasHeight;
    this.canvas.style.width = `${size.cssWidth}px`;
    this.canvas.style.height = `${size.cssHeight}px`;
    this.present(); // Setting the size cleared the canvas
  }

  /** Show the buffer on the page */
  present(): void {
    // A window moved to another monitor may change density without a resize event
    if ((window.devicePixelRatio || 1) !== this.pixelRatio) return this.resize();
    this.pageCtx.imageSmoothingEnabled = false; // Reset whenever the canvas size changes
    this.pageCtx.drawImage(this.ctx.canvas, 0, 0, this.canvas.width, this.canvas.height);
  }
}
