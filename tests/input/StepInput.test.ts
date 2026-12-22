import { beforeEach, describe, expect, it } from 'vitest';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { controlShip } from '../../src/game/Commands';
import { InputState } from '../../src/input/InputState';
import { StepInput } from '../../src/input/StepInput';
import { VELOCITYTAB } from '../../src/data/VelocityTables';
import { FRAME } from '../../src/core/Pace';
import { coordFromSigned } from '../../src/math/PositionVector';
import { GameCommand, ShapeType, ViewMode } from '../../src/types';

let state: GameState;
let input: StepInput;

beforeEach(() => {
  state = new GameState();
  state.reset();
  input = new StepInput();
  input.reset();
  frame();
});

/** What the devices say in one frame */
function frame(devices: Partial<InputState> = {}): void {
  input.collect(Object.assign(new InputState(), devices), state);
}

/** The next game step. True if it fired */
function step(): boolean {
  const before = state.soundQueue.filter(s => s.type === 'noise').length;
  controlShip(state, new GameLoop(state), input.take(state));
  return state.soundQueue.filter(s => s.type === 'noise').length > before;
}

describe('input during a long game step', () => {
  it('a tap of the trigger fires in the next step, once', () => {
    frame({ trigger: true });
    frame();
    frame();
    expect(step()).toBe(true);
    frame();
    expect(step()).toBe(false);
  });

  it('a held trigger fires once', () => {
    const shots = [1, 2, 3].map(() => { frame({ trigger: true }); return step(); });
    expect(shots).toEqual([true, false, false]);
  });

  it('a trigger that is released and pressed again within one step fires again', () => {
    frame({ trigger: true });
    expect(step()).toBe(true);
    frame();
    frame({ trigger: true });
    expect(step()).toBe(true);
  });

  it('the trigger that starts a mission does not fire while it is held', () => {
    input.reset();
    frame({ trigger: true });
    expect(step()).toBe(false);
    frame({ trigger: true });
    expect(step()).toBe(false);
    frame();
    frame({ trigger: true });
    expect(step()).toBe(true);
  });

  it('keys are carried out in the next step, in order', () => {
    frame({ commands: [GameCommand.Speed3, GameCommand.Speed5] });
    frame({ commands: [GameCommand.Shields] });
    expect(state.drainShields).toBe(0);
    step();
    expect(state.newVelocity).toBe(VELOCITYTAB[5]);
    expect(state.drainShields).toBe(8);
    step();
    expect(state.drainShields).toBe(8);
  });

  it('a short push of the stick counts for one step', () => {
    frame({ joystickX: -1 });
    frame({ joystickY: 1 });
    frame();
    step();
    expect([state.joystickX, state.joystickY]).toEqual([-1, 1]);
    frame();
    step();
    expect([state.joystickX, state.joystickY]).toEqual([0, 0]);
  });

  it('the last direction of the stick wins', () => {
    frame({ joystickX: -1 });
    frame({ joystickX: 1 });
    step();
    expect(state.joystickX).toBe(1);
  });
});

describe('pause and abort', () => {
  it('work at once', () => {
    frame({ commands: [GameCommand.Pause] });
    expect(state.isPaused).toBe(true);
    frame({ commands: [GameCommand.Pause] });
    expect(state.isPaused).toBe(false);
    frame({ commands: [GameCommand.AbortMission] });
    expect(state.missionResult?.reason).toBe('aborted');
  });

  it('keys and shots from before the pause still count, those during it do not', () => {
    frame({ commands: [GameCommand.Shields, GameCommand.Pause], trigger: false });
    frame({ commands: [GameCommand.Shields], trigger: true, joystickX: 1 });
    frame({ commands: [GameCommand.Speed0, GameCommand.Pause, GameCommand.Speed9], trigger: true });
    expect(step()).toBe(false);
    expect(state.drainShields).toBe(8);
    expect(state.newVelocity).not.toBe(0);
    expect(state.joystickX).toBe(0);
    frame();
    frame({ trigger: true });
    frame({ commands: [GameCommand.Pause] });
    frame({ commands: [GameCommand.Pause] });
    expect(step()).toBe(true);
  });

  it('a new mission forgets the keys of the last one', () => {
    frame({ commands: [GameCommand.Shields], trigger: true, joystickX: 1 });
    input.reset();
    frame();
    expect(step()).toBe(false);
    expect([state.drainShields, state.joystickX]).toEqual([0, 0]);
  });
});

describe('with the tracking computer (T), which switches the view by itself', () => {
  beforeEach(() => {
    state.galaxyMap[state.currentSector] = 1;
    state.isTrackCompOn = true;
    state.drainAttComp = 2;
    state.plTracked = 0;
    state.shapeType[0] = ShapeType.ZylonFighter;
    state.setZ(0, coordFromSigned(-3000)); // It has just passed us
  });

  it('keys and shots during the long step of the switch count for the next one', () => {
    state.work = 0;
    step();
    expect(state.viewMode).toBe(ViewMode.Aft);
    expect(state.work).toBeGreaterThan(2 * FRAME);
    frame({ commands: [GameCommand.Speed5] });
    frame({ trigger: true, joystickX: 1 });
    frame();
    expect(step()).toBe(true);
    expect(state.newVelocity).toBe(VELOCITYTAB[5]);
    expect(state.joystickX).toBe(1);
  });

  it('a key from a long step goes first, and the switch follows in the next one', () => {
    frame({ commands: [GameCommand.Speed5] });
    step();
    expect([state.viewMode, state.newVelocity]).toEqual([ViewMode.Front, VELOCITYTAB[5]]);
    step();
    expect(state.viewMode).toBe(ViewMode.Aft);
  });
});
