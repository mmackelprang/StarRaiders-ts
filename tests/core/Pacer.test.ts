import { beforeEach, describe, expect, it } from 'vitest';
import { FRAME } from '../../src/core/Pace';
import { Pacer } from '../../src/core/Pacer';

/** Steps and blanks in order, as s and b */
let log: string;
let work: number;
let isRunning: boolean;
let pacer: Pacer;

beforeEach(() => {
  log = '';
  work = 0;
  isRunning = true;
  pacer = new Pacer({
    isRunning: () => isRunning,
    step: () => { log += 's'; return work; },
    blank: () => { log += 'b'; },
  });
  pacer.reset();
});

/** Steps in a number of frames */
function count(frames: number): number {
  log = '';
  for (let f = 0; f < frames; f++) pacer.runFrame();
  return log.replace(/b/g, '').length;
}

describe('Pacer', () => {
  it('waits for the next frame after a short step', () => {
    work = FRAME * 0.7;
    expect(count(100)).toBe(100);
    expect(log.slice(0, 6)).toBe('sbsbsb');
  });

  it('waits for the next frame after a short step, however often the display draws', () => {
    work = FRAME * 0.3;
    for (let f = 0; f < 3; f++) {
      for (const alpha of [0, 0.25, 0.5, 0.75, 1]) pacer.runUntil(alpha);
      pacer.runFrame();
    }
    expect(log).toBe('sbsbsb');
  });

  it.each([1.1, 1.35, 1.5, 2.75, 4.2])('a step of %f frames takes just that long on average, not whole frames', frames => {
    work = FRAME * frames;
    expect(count(2000) * frames / 2000).toBeCloseTo(1, 2);
  });

  it('starts the next step at once when a long one ends within a frame, and waits after a short one', () => {
    work = FRAME * 1.5;
    pacer.runFrame(); // 0 to 1.5
    work = FRAME * 0.3;
    pacer.runFrame(); // 1.5 to 1.8, then waits for 2
    expect(log).toBe('sbsb');
    pacer.runUntil(0);
    expect(log).toBe('sbsbs');
  });

  it('runs a step when it is due within a frame, once', () => {
    work = FRAME * 1.5;
    pacer.runFrame();
    pacer.runUntil(0.45);
    expect(log).toBe('sb');
    pacer.runUntil(0.5);
    pacer.runUntil(0.9);
    pacer.runUntil(1);
    expect(log).toBe('sbs');
  });

  it('gives the same order of steps and frames, however often the display draws', () => {
    const play = (draws: number[]) => {
      log = '';
      pacer.reset();
      const works = [1.1, 0.4, 2.7, 1.9, 1.5, 0.9, 4.2, 1.01];
      for (let f = 0; f < 300; f++) {
        work = FRAME * works[log.length % works.length];
        for (const alpha of draws) pacer.runUntil(alpha);
        pacer.runFrame();
      }
      return log;
    };
    const sixty = play([0]);
    expect(play([])).toBe(sixty);
    expect(play([0, 0.25, 0.5, 0.75])).toBe(sixty);
    expect(play([0.13, 0.99, 1])).toBe(sixty);
  });

  it('progress runs evenly from 0 to 1 over a long step', () => {
    work = FRAME * 2.5;
    pacer.runUntil(0);
    const seen: number[] = [pacer.progress(0), pacer.progress(0.5)];
    pacer.runFrame();
    seen.push(pacer.progress(0), pacer.progress(0.5));
    pacer.runFrame();
    seen.push(pacer.progress(0));
    seen.forEach((p, i) => expect(p).toBeCloseTo(i / 5, 6));
  });

  it('stands still while the game is paused, and goes on where it was', () => {
    work = FRAME * 3;
    pacer.runFrame();
    isRunning = false;
    const before = pacer.progress(0);
    pacer.runFrame();
    pacer.runFrame();
    pacer.runUntil(1);
    expect(log).toBe('sbbb');
    expect(pacer.progress(0.8)).toBe(before);
    isRunning = true;
    pacer.runFrame();
    expect(log).toBe('sbbbb');
    expect(pacer.progress(0)).toBeCloseTo(before + 1 / 3, 6);
    pacer.runFrame();
    pacer.runFrame();
    expect(log).toBe('sbbbbbsb');
  });

  it('does not run a step that falls due in the frame of the pause', () => {
    work = FRAME * 1.4;
    pacer.runFrame();
    isRunning = false;
    pacer.runUntil(1);
    pacer.runFrame();
    expect(log).toBe('sbb');
    isRunning = true;
    pacer.runUntil(0.3);
    expect(log).toBe('sbb');
    pacer.runUntil(0.5);
    expect(log).toBe('sbbs');
  });

  it('advances by one step with the frames before it, or by one frame while the game stands still', () => {
    work = FRAME * 2.5;
    pacer.advance();
    pacer.advance();
    pacer.advance();
    expect(log).toBe('sbbsbbbs');
    isRunning = false;
    pacer.advance();
    expect(log).toBe('sbbsbbbsb');
  });
});
