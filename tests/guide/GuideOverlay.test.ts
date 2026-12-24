import { describe, expect, it } from 'vitest';
import { showsGuideButton } from '../../src/guide/GuideOverlay';

const flying = { isTitle: false, isGameOver: false, isPaused: false, isHelpOpen: false };

describe('guide button', () => {
  it('stays off the view while the player flies', () => {
    expect(showsGuideButton(flying)).toBe(false);
  });

  it('shows on the title screen, the end screen, while paused and with the help open', () => {
    expect(showsGuideButton({ ...flying, isTitle: true })).toBe(true);
    expect(showsGuideButton({ ...flying, isGameOver: true })).toBe(true);
    expect(showsGuideButton({ ...flying, isPaused: true })).toBe(true);
    expect(showsGuideButton({ ...flying, isHelpOpen: true })).toBe(true);
  });
});
