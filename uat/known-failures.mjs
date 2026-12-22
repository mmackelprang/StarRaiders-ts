/**
 * Checks that fail today for a known reason: { journey: { 'check label': reason } }.
 *
 * Only the named check is excused. When it passes, the run fails with "unexpected
 * pass" until the entry is removed here, so that a later regression is not hidden.
 */

export const KNOWN_FAILURES = {};
