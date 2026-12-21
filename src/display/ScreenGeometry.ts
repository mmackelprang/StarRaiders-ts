/**
 * Screen geometry — maps native Atari resolution to canvas.
 *
 * Native: 160×100 (96 rows GR7 playfield + title line + 2-row control panel)
 * Pixel aspect ratio: ~12:7 (NTSC Atari pixels are wider than tall)
 * Canvas is scaled up with CSS `image-rendering: pixelated`.
 */

import { PF_WIDTH, SCREEN_HEIGHT, PIXEL_ASPECT } from '../constants';

export class ScreenGeometry {
  /** Native width in Atari pixels */
  readonly nativeWidth = PF_WIDTH;    // 160
  /** Native height in Atari pixels */
  readonly nativeHeight = SCREEN_HEIGHT; // 100
  /** Canvas element */
  readonly canvas: HTMLCanvasElement;
  /** 2D rendering context */
  readonly ctx: CanvasRenderingContext2D;
  /** Integer scale factor */
  scale = 4;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.resize();
  }

  /** Recalculate scale to fit the window */
  resize(): void {
    const maxW = window.innerWidth;
    const maxH = window.innerHeight;

    // Account for pixel aspect ratio: displayed width = native * scale * aspect
    const scaleX = Math.floor(maxW / (this.nativeWidth * PIXEL_ASPECT));
    const scaleY = Math.floor(maxH / this.nativeHeight);
    this.scale = Math.max(1, Math.min(scaleX, scaleY));

    // Set canvas to native resolution (we render at 1:1, CSS scales up)
    this.canvas.width = this.nativeWidth;
    this.canvas.height = this.nativeHeight;

    // CSS size accounts for pixel aspect ratio
    const displayW = Math.round(this.nativeWidth * this.scale * PIXEL_ASPECT);
    const displayH = this.nativeHeight * this.scale;
    this.canvas.style.width = `${displayW}px`;
    this.canvas.style.height = `${displayH}px`;

    // Ensure pixelated rendering
    this.ctx.imageSmoothingEnabled = false;
  }
}
