/** Support for playing at random: repeatable choices, and rules that must always hold */

/** Repeatable random whole numbers below a limit (mulberry32), separate from the game's own */
export function randomSource(seed) {
  let a = seed;
  return limit => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % limit;
  };
}

/** Everything wrong with a state, in words. `previous` is an earlier state of the same page */
export function problems(state, previous) {
  const found = [];
  const check = (ok, text) => { if (!ok) found.push(text); };
  const inRange = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

  check(state.energy !== null, 'the energy digits are not decimal');
  check(inRange(state.speed, 0, 511), 'the speed is out of range');
  check(inRange(state.kills, 0, 9999), 'the kill count is out of range');
  check(Number.isInteger(state.score), 'the score is not a number');
  check(inRange(state.sector, 0, 127), 'the ship is off the chart');
  check(inRange(state.warpMarker.column, 0, 127) && inRange(state.warpMarker.row, 0, 127), 'the warp marker is off the chart');
  check(state.chart.every(c => inRange(c, 0, 5) || c >= 0x80), 'a sector has impossible contents');
  check(state.damage.every(d => inRange(d, 0, 2)), 'a damage level is impossible');
  for (const field of ['view', 'warp']) check(!state[field].startsWith('unknown'), state[field]);
  check(state.objects.every(o => !o.kind.startsWith('unknown')), 'an object has an unknown shape');
  check(!state.message?.startsWith('(no text'), `message: ${state.message}`);
  check(state.energy !== 0 || state.over, 'the ship flies on without energy');

  const sameMission = state.screen === 'playing' && previous.screen === 'playing' && !state.over && !previous.over;
  if (sameMission) {
    check(state.zylonsLeft <= previous.zylonsLeft + 2 * (previous.starbases - state.starbases),
      'Zylons multiplied');
    check(state.kills >= previous.kills, 'the kill count went down');
    // Entering a sector is the only way there, and that takes a warp
    check(state.sector === previous.sector || state.warp !== 'engaged', 'the ship changed sector while still accelerating');
  }
  return found;
}

/** Longest possible warp: 254 frames to reach top speed, 250 + 3 in hyperspace (asm 10544), and some slack */
export const LONGEST_WARP = 600;

/**
 * Follows a whole session: collects broken rules, and counts what was played, so that a session
 * that got nowhere cannot pass for a good one. Hand `see` every state and the frames it took.
 */
export function createLogbook(first) {
  let previous = first;
  let warpFrames = 0;
  const problemsFound = new Map();
  const played = { frames: 0, paused: 0, missions: 1, warps: 0, blindWarps: 0, kills: 0, dockings: 0, views: {} };

  return {
    played,
    problems: problemsFound,
    see(state, frames, lastKeys = []) {
      played.frames += frames;
      const found = problems(state, previous);
      if (state.screen === 'playing' && !state.over) {
        if (state.paused) played.paused += frames;
        else {
          played.views[state.view] = (played.views[state.view] ?? 0) + frames;
          warpFrames = state.warp === 'off' ? 0 : warpFrames + frames;
        }
        if (previous.screen === 'playing' && state.sector !== previous.sector) {
          played.warps++;
          if (state.view !== 'front') played.blindWarps++;
        }
        if (previous.docking !== 1 && state.docking === 1) played.dockings++;
      } else warpFrames = 0;
      if (previous.screen === 'title' && state.screen === 'playing') played.missions++;
      else if (state.screen === 'playing') played.kills += Math.max(0, state.kills - previous.kills);
      if (warpFrames > LONGEST_WARP) found.push(`a warp is not over after ${LONGEST_WARP} frames`);

      for (const problem of found) {
        if (!problemsFound.has(problem)) problemsFound.set(problem, { frame: played.frames, lastKeys });
      }
      previous = state;
    },
  };
}
