import { afterEach, describe, it, expect, vi } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { GameLoop } from '../../src/core/GameLoop';
import { selectWarp } from '../../src/game/Hyperwarp';
import { InputState } from '../../src/input/InputState';
import { KeyboardInput } from '../../src/input/KeyboardInput';
import { GamepadInput } from '../../src/input/GamepadInput';
import { coordFromSigned, coordToSigned } from '../../src/math/PositionVector';
import { GameCommand, ViewMode } from '../../src/types';

/** Steer for 10 frames with a target straight ahead and return its new x and y */
function steer(joystickX: number, joystickY: number) {
  const state = new GameState();
  state.reset();
  state.setX(0, coordFromSigned(0));
  state.setY(0, coordFromSigned(0));
  state.setZ(0, coordFromSigned(4000));
  const loop = new GameLoop(state);
  for (let i = 0; i < 10; i++) loop.rotateField(joystickX, joystickY);
  return { x: coordToSigned(state.getX(0)), y: coordToSigned(state.getY(0)) };
}

describe('steering (asm lines 3375-3417)', () => {
  it('moves a target ahead against the turn', () => {
    expect(steer(1, 0).x).toBeLessThan(-300);
    expect(steer(-1, 0).x).toBeGreaterThan(300);
  });

  it('dips the nose with the stick up, so a target ahead rises', () => {
    expect(steer(0, -1).y).toBeGreaterThan(300);
    expect(steer(0, 1).y).toBeLessThan(-300);
  });

  it('moves the chart marker the way the stick points', () => {
    const state = new GameState();
    state.reset();
    state.viewMode = ViewMode.GalacticChart;
    const row = state.warpArrivalRow;
    selectWarp(state, 0, -1);
    expect(state.warpArrivalRow).toBe(row - 1);
  });
});

describe('input devices', () => {
  afterEach(() => vi.unstubAllGlobals());

  function keyboard() {
    const target = new EventTarget();
    vi.stubGlobal('window', target);
    const keys = new KeyboardInput();
    const send = (type: string, code: string, repeat = false) =>
      target.dispatchEvent(Object.assign(new Event(type), { code, repeat }));
    const poll = () => { const input = new InputState(); keys.poll(input); return input; };
    return { send, poll };
  }

  it('reports arrow keys as Atari joystick directions', () => {
    for (const [code, x, y] of [
      ['ArrowUp', 0, -1], ['ArrowDown', 0, 1], ['ArrowLeft', -1, 0], ['ArrowRight', 1, 0],
    ] as const) {
      const { send, poll } = keyboard();
      send('keydown', code);
      expect([poll().joystickX, poll().joystickY], code).toEqual([x, y]);
    }
  });

  it('reports a tap shorter than a frame as one trigger press', () => {
    const { send, poll } = keyboard();
    send('keydown', 'Space');
    send('keyup', 'Space');
    expect(poll().trigger).toBe(true);
    expect(poll().trigger).toBe(false);
  });

  it('gives one command for a key that is held down', () => {
    const { send, poll } = keyboard();
    send('keydown', 'KeyS');
    expect(poll().commands).toEqual([GameCommand.Shields]);
    send('keydown', 'KeyS', true);
    expect(poll().commands).toEqual([]);
    send('keyup', 'KeyS');
    send('keydown', 'KeyS');
    expect(poll().commands).toEqual([GameCommand.Shields]);
  });

  it('gives every command key pressed within one frame, in order', () => {
    const { send, poll } = keyboard();
    send('keydown', 'KeyS');
    send('keydown', 'KeyC');
    expect(poll().commands).toEqual([GameCommand.Shields, GameCommand.Computer]);
    expect(poll().commands).toEqual([]);
  });

  it('releases all keys when the window loses focus', () => {
    const { send, poll } = keyboard();
    send('keydown', 'ArrowLeft');
    send('keydown', 'Space');
    poll();
    send('blur', '');
    const input = poll();
    expect([input.joystickX, input.trigger]).toEqual([0, false]);
  });

  it('reports gamepad stick and d-pad as Atari joystick directions', () => {
    const poll = (axes: number[], pressed: number) => {
      const buttons = Array.from({ length: 16 }, (_, i) => ({ pressed: i === pressed }));
      vi.stubGlobal('navigator', { getGamepads: () => [{ axes, buttons }] });
      const input = new InputState();
      new GamepadInput().poll(input);
      return [input.joystickX, input.joystickY];
    };
    expect(poll([0, -1], -1)).toEqual([0, -1]); // Browsers report stick up as -1
    expect(poll([0, 1], -1)).toEqual([0, 1]);
    expect(poll([0, 0], 12)).toEqual([0, -1]);
    expect(poll([0, 0], 13)).toEqual([0, 1]);
  });
});
