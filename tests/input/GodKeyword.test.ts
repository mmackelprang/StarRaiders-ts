import { afterEach, describe, expect, it, vi } from 'vitest';
import { InputState } from '../../src/input/InputState';
import { KeyboardInput } from '../../src/input/KeyboardInput';
import { GameCommand } from '../../src/types';

afterEach(() => vi.unstubAllGlobals());

/** Presses keys on a new keyboard, polling after each one; returns the commands of each poll */
function press(events: object[], isGod?: () => boolean): GameCommand[][] {
  const target = new EventTarget();
  vi.stubGlobal('window', target);
  const keyboard = new KeyboardInput(isGod);
  return events.map(e => {
    target.dispatchEvent(Object.assign(new Event('keydown'), { repeat: false }, e));
    const input = new InputState();
    keyboard.poll(input);
    return [...input.commands];
  });
}

const X = { code: 'KeyX' };

describe('the xxxxx keyword', () => {
  it('five X presses push ToggleGod once, with Unknown each time', () => {
    const polls = press([X, X, X, X, X]);
    for (const commands of polls) expect(commands).toContain(GameCommand.Unknown);
    expect(polls.flat().filter(c => c === GameCommand.ToggleGod)).toHaveLength(1);
    expect(polls[4]).toEqual([GameCommand.Unknown, GameCommand.ToggleGod]);
  });

  it('ten X presses toggle twice', () => {
    const polls = press(Array(10).fill(X));
    expect(polls.flat().filter(c => c === GameCommand.ToggleGod)).toHaveLength(2);
  });

  it('four X then KeyQ then X does not toggle', () => {
    const polls = press([X, X, X, X, { code: 'KeyQ' }, X]);
    expect(polls.flat()).not.toContain(GameCommand.ToggleGod);
  });

  it('repeat events do not count', () => {
    const polls = press([X, { ...X, repeat: true }, { ...X, repeat: true }, { ...X, repeat: true }, X]);
    expect(polls.flat()).not.toContain(GameCommand.ToggleGod);
  });

  it('ctrl+X does not count', () => {
    const polls = press([X, X, X, X, { ...X, ctrlKey: true }]);
    expect(polls.flat()).not.toContain(GameCommand.ToggleGod);
  });

  it('a single X press gives only Unknown', () => {
    expect(press([X])).toEqual([[GameCommand.Unknown]]);
  });

  it('B gives Unknown when god is off and ClearSector when on', () => {
    expect(press([{ code: 'KeyB' }])).toEqual([[GameCommand.Unknown]]);
    expect(press([{ code: 'KeyB' }], () => false)).toEqual([[GameCommand.Unknown]]);
    expect(press([{ code: 'KeyB' }], () => true)).toEqual([[GameCommand.ClearSector]]);
  });
});
