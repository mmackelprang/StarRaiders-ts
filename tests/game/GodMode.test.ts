import { describe, expect, it } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { toggleGod } from '../../src/game/GodMode';
import { BeepPattern, SubSystem } from '../../src/types';

describe('god mode', () => {
  it('toggleGod flips the flag and beeps', () => {
    const state = new GameState();
    expect(state.godMode).toBe(false);
    toggleGod(state);
    expect(state.godMode).toBe(true);
    expect(state.soundQueue).toEqual([{ type: 'beep', pattern: BeepPattern.Acknowledge }]);
    state.soundQueue = [];
    toggleGod(state);
    expect(state.godMode).toBe(false);
    expect(state.soundQueue).toEqual([{ type: 'beep', pattern: BeepPattern.Acknowledge }]);
  });

  it('turning on repairs all subsystems; turning off keeps current damage', () => {
    const state = new GameState();
    state.subsystemDamage[SubSystem.Engines] = 2;
    state.subsystemDamage[SubSystem.Computer] = 1;
    toggleGod(state);
    expect(Array.from(state.subsystemDamage)).toEqual([0, 0, 0, 0, 0, 0]);

    state.subsystemDamage[SubSystem.Shields] = 1;
    toggleGod(state);
    expect(state.godMode).toBe(false);
    expect(state.subsystemDamage[SubSystem.Shields]).toBe(1);
  });

  it('godMode survives state.reset()', () => {
    const state = new GameState();
    toggleGod(state);
    state.reset();
    expect(state.godMode).toBe(true);
  });
});
