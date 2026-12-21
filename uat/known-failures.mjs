/**
 * Checks that fail today for a known reason: { journey: { 'check label': reason } }.
 *
 * Only the named check is excused. When it passes, the run fails with "unexpected
 * pass" until the entry is removed here, so that a later regression is not hidden.
 */

/** Found by this suite, not in any plan or issue yet */
const NEW = 'New bug, not planned yet:';

export const KNOWN_FAILURES = {
  warp: {
    'Zylon sector: red alert is announced': 'GitHub issue #8: RED ALERT is never shown (asm 4884)',
  },
  'zylon-movement': {
    'the first groups set out after about 70 seconds': `${NEW} they wait for 8 turns, about 5 minutes (asm 8939-8954)`,
    'a group moves one sector at a time': `${NEW} a ship can move many times in one turn (marker bit, asm 9016-9018 and 9081)`,
    'a group moves as a whole': `${NEW} single ships split off (asm 9077-9084)`,
  },
};
