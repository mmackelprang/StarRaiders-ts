/**
 * Checks that fail today for a known reason: { journey: { 'check label': reason } }.
 *
 * Only the named check is excused. When it passes, the run fails with "unexpected
 * pass" until the entry is removed here, so that a later regression is not hidden.
 */

const STEERING = 'Stage 1 task 1: stick directions are reversed';
const KILLS = 'Stage 1 task 2: kills do not reach the chart';
const STARBASES = 'Stage 1 task 3: starbases never appear in space';
const ENDINGS = 'Stage 1 task 4: a mission does not end properly';
const MESSAGES = 'Stage 1 task 5: wrong message codes';
/** Found by this suite, not in any plan yet */
const NEW = 'New bug, not planned yet:';

export const KNOWN_FAILURES = {
  steering: {
    'ArrowRight moves a target ahead left': STEERING,
    'ArrowLeft moves a target ahead right': STEERING,
    'ArrowUp moves the warp marker up on the chart': STEERING,
    'ArrowDown moves the warp marker down on the chart': STEERING,
  },
  gamepad: {
    'stick right moves a target ahead left': STEERING,
    'd-pad right moves a target ahead left': STEERING,
    'stick up moves the warp marker up on the chart': STEERING,
    'd-pad up moves the warp marker up on the chart': STEERING,
  },
  'kill-zylon': {
    'a kill takes one ship off the chart': KILLS,
    'shooting down a Zylon torpedo is not a kill': KILLS,
  },
  'clear-sector': {
    'ship 1 of 4 leaves 3 on the chart': KILLS,
    'ship 2 of 4 leaves 2 on the chart': KILLS,
    'ship 3 of 4 is there to fight': 'Stage 1 task 2: destroyed ships are not replaced from the sector',
  },
  winning: {
    'destroying the last Zylon ends the mission at once': KILLS,
    'the reason is recorded as complete': ENDINGS,
  },
  docking: { 'a starbase is waiting in its sector': STARBASES },
  'shoot-starbase': { 'a starbase is waiting in its sector': STARBASES },
  escape: {
    'Escape ends the mission': ENDINGS,
    'the reason is recorded as aborted': ENDINGS,
    'Escape during a warp ends the mission and the warp': ENDINGS,
  },
  'hit-shields-down': {
    'the reason is recorded as destroyed': ENDINGS,
    'the engines no longer respond': ENDINGS,
    'the torpedoes no longer respond': ENDINGS,
  },
  'energy-out': { 'the reason is recorded as energy': ENDINGS },
  replay: { 'Space after the end returns to the title screen': ENDINGS },
  'random-keys': { 'after every mission a new one can be played': ENDINGS },
  warp: {
    'empty sector: hyperspace is announced': MESSAGES,
    'empty sector: arrival is announced': MESSAGES,
    'Zylon sector: hyperspace is announced': MESSAGES,
    'Zylon sector: red alert is announced': `${NEW} RED ALERT is never shown (asm 4884)`,
  },
  'warp-abort': {
    'a speed key aborts a warp': `${NEW} the speed changes instead (asm 7198-7200)`,
    'a speed key does not leave the warp stuck': `${NEW} the warp never finishes (asm 7198-7200)`,
  },
  damage: {
    'damaged engines go no faster than speed 5': `${NEW} damage does not limit the speed keys (asm 7202-7206)`,
    'destroyed shields give no protection': `${NEW} S switches destroyed shields back on (asm 8812-8825)`,
  },
  'held-keys': {
    'holding S switches the shields once': `${NEW} key repeat counts as pressing again`,
    'the ship stops turning when the window loses the focus': `${NEW} a key released elsewhere stays pressed`,
  },
  title: {
    'the Space press that starts the mission does not also fire': `${NEW} a held Space also counts as the trigger`,
  },
  'hit-shields-up': {
    'its explosion is not drawn in the corner of the screen': `${NEW} processPlayerHit clears the torpedo position before it copies it`,
  },
};
