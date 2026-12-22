/**
 * Title line: which message is shown, for how long, and what follows it.
 *
 * Asm reference: UPDTITLE and SETTITLE at lines 7722-7903.
 */

import { GameState } from '../core/GameState';
import { TITLE_WORK } from '../core/Pace';
import { EOP, EOS, LONG, PHRASETAB } from '../data/PhraseTable';

const NONE = 0xFF;
const SHORT_LIFETIME = 60;
const LONG_LIFETIME = 254;

interface Segment { lifetime: number; next: number }

/** Lifetime and follow-up of each phrase segment, by offset into PHRASETAB (asm lines 7893-7902) */
const SEGMENTS = new Map<number, Segment>();
{
  let offset = 0;
  for (const tokens of PHRASETAB) {
    const end = offset + tokens.length;
    const flags = tokens[tokens.length - 1] & (EOP | EOS);
    SEGMENTS.set(offset, {
      lifetime: flags === LONG ? LONG_LIFETIME : SHORT_LIFETIME,
      next: flags === EOS ? end : NONE,
    });
    offset = end;
  }
}

function show(state: GameState, phrase: number): void {
  state.titlePhrase = phrase;
  // The port's own view names are not in the table
  const segment = SEGMENTS.get(phrase);
  state.titleLifetime = segment?.lifetime ?? SHORT_LIFETIME;
  if (segment) state.work += TITLE_WORK;
}

/** Phase 24: show a new message at once, or count down the present one */
export function updateTitle(state: GameState): void {
  if (state.newTitlePhrase !== NONE) {
    show(state, state.newTitlePhrase);
    state.newTitlePhrase = NONE;
  } else if (state.titlePhrase === NONE && state.queuedTitlePhrase !== 0) {
    show(state, state.queuedTitlePhrase);
  }

  if (state.titleLifetime > 0 && --state.titleLifetime === 0) {
    const next = SEGMENTS.get(state.titlePhrase)?.next ?? NONE;
    if (next === NONE) state.titlePhrase = NONE;
    else show(state, next);
  }
}
