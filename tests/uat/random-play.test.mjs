import { describe, expect, it } from 'vitest';
import { createLogbook, LONGEST_WARP, problems, randomSource } from '../../uat/lib/random-play.mjs';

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

describe('the logbook of a session', () => {
  const playing = { ...healthy, paused: false, docking: 0 };

  it('counts what was played', () => {
    const { played, see } = createLogbook(playing);
    see({ ...playing, paused: true }, 5);
    see({ ...playing, view: 'aft', kills: 2 }, 10);
    see({ ...playing, sector: 73, kills: 3 }, 10);
    see({ ...playing, sector: 73, kills: 3, docking: 1 }, 10);
    see({ ...playing, sector: 74, view: 'scan' }, 10);
    see({ ...playing, screen: 'title' }, 10);
    see(playing, 10);
    expect(played).toEqual({
      frames: 65, paused: 5, missions: 2, warps: 2, blindWarps: 1, kills: 3, dockings: 1, views: { front: 30, aft: 10, scan: 10 },
    });
  });

  it('notices a warp that never ends, but not one that is paused', () => {
    const warping = { ...playing, warp: 'hyperspace' };
    const { problems: found, see } = createLogbook(playing);
    see(warping, LONGEST_WARP);
    see({ ...warping, paused: true }, 1000);
    expect([...found.keys()]).toEqual([]);
    see(warping, 1);
    expect([...found.keys()].join()).toMatch(/warp is not over/);
  });

  it('notices a broken rule once, with the first moment it was seen', () => {
    const { problems: found, see } = createLogbook(playing);
    see({ ...playing, energy: null }, 3, ['a']);
    see({ ...playing, energy: null }, 3, ['b']);
    expect([...found.values()]).toEqual([{ frame: 3, lastKeys: ['a'] }]);
  });
});
