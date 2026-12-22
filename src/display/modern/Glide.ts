/** After a pause in drawing this long, in the unit of the caller's time, there is nothing to move from */
const GAP = 4;

/** Follows values that jump, such as a colour or a place, with an even change over some time */
export class Glide<T extends readonly number[]> {
  private from: T | null = null;
  private to: T | null = null;
  private startedAt = -Infinity;
  private drawnAt = -Infinity;

  /** @param duration In the unit of the times given to at(): game steps or frames */
  constructor(private readonly duration: number) {}

  /** The values to draw at a time, while the game asks for `target` */
  at(time: number, target: T): T {
    if (this.to === null || time - this.drawnAt > GAP) {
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
    const part = Math.min(1, Math.max(0, (time - this.startedAt) / this.duration));
    return this.to!.map((v, i) => this.from![i] + (v - this.from![i]) * part) as unknown as T;
  }
}
