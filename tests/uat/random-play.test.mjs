import { describe, expect, it } from 'vitest';
import { problems, randomSource } from '../../uat/lib/random-play.mjs';

const healthy = {
  screen: 'playing', energy: 9999, speed: 32, kills: 0, score: 0, sector: 72, over: false,
  warpMarker: { column: 67, row: 71 }, chart: Array(128).fill(1), damage: [0, 0, 0, 0, 0, 0],
  view: 'front', warp: 'off', message: null, objects: [{ kind: 'torpedo' }], zylonsLeft: 128, starbases: 2,
};

describe('playing at random', () => {
  it('repeats the same choices for the same seed', () => {
    const draw = seed => { const r = randomSource(seed); return Array.from({ length: 20 }, () => r(100)); };
    expect(draw(3)).toEqual(draw(3));
    expect(draw(3)).not.toEqual(draw(4));
    expect(draw(3).every(n => n >= 0 && n < 100)).toBe(true);
  });

  it('finds nothing wrong with a healthy game', () => {
    expect(problems(healthy, healthy)).toEqual([]);
  });

  it.each([
    ['bad energy digits', { energy: null }, /energy digits/],
    ['flying without energy', { energy: 0 }, /without energy/],
    ['a sector off the chart', { sector: 128 }, /off the chart/],
    ['impossible sector contents', { chart: [9] }, /impossible contents/],
    ['a message without text', { message: '(no text for phrase $ee)' }, /no text/],
    ['more Zylons than before', { zylonsLeft: 140 }, /multiplied/],
    ['kills that are taken back', { kills: -1 }, /kill count/],
  ])('notices %s', (_, change, text) => {
    expect(problems({ ...healthy, ...change }, healthy).join()).toMatch(text);
  });
});
