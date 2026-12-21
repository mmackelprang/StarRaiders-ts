import { beforeEach, describe, it, expect } from 'vitest';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { titleText } from '../../src/display/TitleLineRenderer';
import { controlShip, processCommands } from '../../src/game/Commands';
import { InputState } from '../../src/input/InputState';
import { GameCommand, ViewMode } from '../../src/types';

let state: GameState;
let loop: GameLoop;

beforeEach(() => {
  state = new GameState();
  state.reset();
  loop = new GameLoop(state);
});

/** One frame of play with these inputs, as main.ts runs it */
function frame(input: Partial<InputState> = {}) {
  controlShip(state, loop, Object.assign(new InputState(), input));
  loop.tick();
}

const press = (...commands: GameCommand[]) => frame({ commands });

/** Everything in the game state, to compare */
const snapshot = () => JSON.stringify(state, (_, v) => (ArrayBuffer.isView(v) ? Array.from(v as Uint8Array) : v));

describe('pause', () => {
  it('stops every command, the trigger and the joystick', () => {
    press(GameCommand.Pause);
    expect(state.isPaused).toBe(true);
    const paused = snapshot();

    for (let c = GameCommand.Speed0; c <= GameCommand.ManualTarget; c++) press(c);
    frame({ joystickX: 1, joystickY: -1 });
    frame({ trigger: true });
    frame();
    expect(snapshot()).toBe(paused);
  });

  it('stops the warp marker on the chart', () => {
    state.viewMode = ViewMode.GalacticChart;
    press(GameCommand.Pause);
    const paused = snapshot();
    for (let i = 0; i < 4; i++) frame({ joystickX: 1, joystickY: 1 });
    expect(snapshot()).toBe(paused);
  });

  it('does not fire afterwards because of a trigger pressed while paused', () => {
    press(GameCommand.Pause);
    frame({ trigger: true });
    frame({ trigger: true, commands: [GameCommand.Pause] });
    frame({ trigger: true });
    expect([state.isPaused, ...state.torpedoLife]).toEqual([false, 0, 0]);
    frame();
    frame({ trigger: true }); // A new press fires
    expect(state.torpedoLife[0]).toBeGreaterThan(0);
  });

  it('does not fire in the frame that pauses or resumes', () => {
    frame({ trigger: true, commands: [GameCommand.Pause] });
    expect(state.torpedoLife).toEqual([0, 0]);
    frame();
    frame({ trigger: true, commands: [GameCommand.Pause] });
    expect(state.torpedoLife).toEqual([0, 0]);
  });

  it('applies keys of one frame in order', () => {
    press(GameCommand.Pause, GameCommand.Shields);
    expect([state.isPaused, state.drainShields]).toEqual([true, 0]);
    press(GameCommand.Shields, GameCommand.Pause);
    expect([state.isPaused, state.drainShields]).toEqual([false, 0]);
  });

  it('can be left with Escape, which ends the mission', () => {
    press(GameCommand.Pause);
    press(GameCommand.AbortMission);
    expect([state.isPaused, state.missionResult?.reason]).toEqual([false, 'aborted']);
  });

  it('freezes a running hyperwarp and an explosion', () => {
    press(GameCommand.Hyperwarp);
    for (let i = 0; i < 100; i++) frame();
    press(GameCommand.Pause);
    const paused = snapshot();
    press(GameCommand.Speed3); // Would abort the warp
    for (let i = 0; i < 50; i++) frame();
    expect(snapshot()).toBe(paused);
  });
});

describe('paused title bar', () => {
  it('shows PAUSED, then the interrupted message for its remaining time', () => {
    press(GameCommand.Shields);
    for (let i = 0; i < 20; i++) frame();
    const [text, lifetime] = [titleText(state), state.titleLifetime];
    expect(text).toBe('SHIELDS ON');

    press(GameCommand.Pause);
    for (let i = 0; i < 200; i++) frame();
    expect(titleText(state)).toBe('PAUSED');

    state.isPaused = false;
    expect([titleText(state), state.titleLifetime]).toEqual([text, lifetime]);
    for (let i = 0; i < lifetime - 1; i++) frame();
    expect(titleText(state)).toBe('SHIELDS ON');
    frame();
    expect(titleText(state)).toBe('');
  });
});

describe('two commands in one frame', () => {
  it('both take effect', () => {
    press(GameCommand.Shields, GameCommand.Computer);
    expect([state.drainShields, state.drainAttComp]).toEqual([8, 2]);
  });

  it('are ignored after the mission has ended', () => {
    processCommands(state, [GameCommand.AbortMission, GameCommand.Shields, GameCommand.Pause]);
    expect([state.missionResult?.reason, state.drainShields, state.isPaused]).toEqual(['aborted', 0, false]);
  });
});
