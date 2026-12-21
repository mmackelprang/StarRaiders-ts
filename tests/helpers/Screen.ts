import { PF_WIDTH, SCREEN_HEIGHT } from '../../src/constants';
import { ScreenGeometry } from '../../src/display/ScreenGeometry';

/** Drawing context without a browser. `pixels` is what was drawn last */
export class FakeContext {
  pixels = new Uint8ClampedArray(PF_WIDTH * SCREEN_HEIGHT * 4);
  imageSmoothingEnabled = false;
  createImageData = (width: number, height: number) =>
    ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
  putImageData = (image: ImageData) => { this.pixels = image.data.slice(); };
  drawImage(): void {}

  pixel(col: number, line: number): number[] {
    const i = (line * PF_WIDTH + col) * 4;
    return Array.from(this.pixels.slice(i, i + 3));
  }
}

export function fakeScreen() {
  const ctx = new FakeContext();
  const screen = { ctx, present() {} } as unknown as ScreenGeometry;
  return { screen, pixel: (col: number, line: number) => ctx.pixel(col, line) };
}
