/** After a pause in drawing this long, in game steps, there is nothing to move from */
const GAP_STEPS = 4;

/** Follows values that jump, such as a colour or a place, with an even change over some game steps */
export class Glide<T extends readonly number[]> {
  private from: T | null = null;
  private to: T | null = null;
  private startedAt = -Infinity;
  private drawnAt = -Infinity;

  constructor(private readonly steps: number) {}

  /** The values to draw at a time in game steps, while the game asks for `target` */
  at(time: number, target: T): T {
    if (this.to === null || time - this.drawnAt > GAP_STEPS) {
      this.from = this.to = target;
    } else if (target.some((v, i) => v !== this.to![i])) {
      this.from = this.now(time);
      this.to = target;
      this.startedAt = time;
    }
    this.drawnAt = time;
    return this.now(time);
  }

  private now(time: number): T {
    const part = Math.min(1, Math.max(0, (time - this.startedAt) / this.steps));
    return this.to!.map((v, i) => this.from![i] + (v - this.from![i]) * part) as unknown as T;
  }
}
