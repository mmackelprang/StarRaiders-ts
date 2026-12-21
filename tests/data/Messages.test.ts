import { beforeEach, describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';
import { PHRASETAB, TITLE_PHRASES, WORDTAB } from '../../src/data/PhraseTable';
import { spawnStarbase } from '../../src/game/Docking';
import { abortHyperwarp, engageHyperwarp } from '../../src/game/Hyperwarp';
import { coordFromSigned } from '../../src/math/PositionVector';

let state: GameState;
let loop: GameLoop;

beforeEach(() => {
  state = new GameState();
  state.reset();
  state.newVelocity = 0;
  loop = new GameLoop(state);
});

/** Run the game until the title line shows another text, and return it */
function nextMessage(maxFrames: number): string | undefined {
  const before = state.titlePhrase;
  for (let f = 0; f < maxFrames; f++) {
    loop.tick();
    const phrase = state.titlePhrase;
    if (phrase !== before && phrase !== 0xFF) return TITLE_PHRASES[phrase];
  }
  return undefined;
}

describe('hyperwarp messages', () => {
  it('names each phase', () => {
    state.warpArrivalColumn = 0x4B; // One sector to the right
    engageHyperwarp(state);
    state.galaxyMap[0x49] = 0;
    expect(nextMessage(1)).toBe('HYPERWARP ENGAGED');
    expect(nextMessage(300)).toBe('HYPERSPACE');
    expect(nextMessage(300)).toBe('HYPERWARP COMPLETE');
    expect(state.currentSector).toBe(0x49);
  });

  it('says when it is aborted', () => {
    engageHyperwarp(state);
    loop.tick();
    abortHyperwarp(state);
    expect(nextMessage(1)).toBe('HYPERWARP ABORTED');
  });
});

describe('docking messages', () => {
  beforeEach(() => {
    state.galaxyMap[state.currentSector] = 5;
    spawnStarbase(state);
    state.setX(2, coordFromSigned(0));
    state.setY(2, coordFromSigned(10));
    state.setZ(2, coordFromSigned(300));
  });

  it('names orbit and transfer', () => {
    state.velocityLo = 0;
    expect(nextMessage(2)).toBe('ORBIT ESTABLISHED');
    expect(nextMessage(61)).toBe('STANDBY');
    expect(nextMessage(800)).toBe('TRANSFER COMPLETE');
  });

  it('says when it is aborted', () => {
    loop.tick();
    state.newVelocity = 1;
    expect(nextMessage(1)).toBe('DOCKING ABORTED');
  });
});

describe('TITLE_PHRASES', () => {
  it('has the texts of PHRASETAB at its offsets (asm line 10802 on)', () => {
    const phrases = new Map<number, string>();
    let offset = 0;
    for (const tokens of PHRASETAB) {
      const text = tokens.map(t => (WORDTAB[t & 0x3F] ?? '').trim()).join(' ');
      phrases.set(offset, text);
      offset += tokens.length;
    }
    for (const [key, text] of Object.entries(TITLE_PHRASES)) {
      const code = Number(key);
      if (code >= 0xF0) continue; // View names, added by the port
      expect(text, `$${code.toString(16)}`).toBe(phrases.get(code));
    }
  });
});
