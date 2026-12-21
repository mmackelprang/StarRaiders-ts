/** Duration of a fade in game steps. The FlashLimiter keeps a color at least as long */
export const FADE_STEPS = 10;
/** After a pause in drawing this long, such as in another view, there is nothing to fade from */
const GAP_STEPS = 4;

export type RGB = [number, number, number];

export const mix = (a: RGB, b: RGB, part: number): RGB =>
  [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * part)) as RGB;

/** Follows a color that changes suddenly with a soft fade */
export class FadingColor {
  private from: RGB = [0, 0, 0];
  private to: RGB = [0, 0, 0];
  private startedAt = -Infinity;
  private drawnAt = -Infinity;

  /** The color to draw at a time in game steps, while the game asks for `target` */
  at(time: number, target: RGB): RGB {
    if (time - this.drawnAt > GAP_STEPS) {
      this.from = this.to = target;
    } else if (target.some((c, i) => c !== this.to[i])) {
      this.from = this.color(time);
      this.to = target;
      this.startedAt = time;
    }
    this.drawnAt = time;
    return this.color(time);
  }

  private color(time: number): RGB {
    return mix(this.from, this.to, Math.min(1, Math.max(0, (time - this.startedAt) / FADE_STEPS)));
  }
}
