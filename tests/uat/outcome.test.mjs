import { describe, expect, it } from 'vitest';
import { exitCode, isFromDevServer, judge } from '../../uat/lib/outcome.mjs';

const pass = label => ({ label, status: 'pass' });
const fail = label => ({ label, status: 'fail' });
const unchecked = (label, because) => ({ label, status: 'not checked', because });

describe('judging a journey', () => {
  it('passes only when every check passed', () => {
    expect(judge([pass('a'), pass('b')]).status).toBe('pass');
    expect(judge([pass('a'), fail('b')]).status).toBe('fail');
  });

  it('never passes when nothing was checked', () => {
    expect(judge([]).status).toBe('not checked');
    expect(judge([pass('a'), unchecked('b', 'no gamepad')]).status).toBe('not checked');
  });

  it('reports a crash, even when the checks before it passed or were known to fail', () => {
    expect(judge([pass('a')], {}, new Error('boom')).status).toBe('error');
    expect(judge([fail('a')], { a: 'bug' }, new Error('boom')).status).toBe('error');
  });

  it('accepts a known failure, and the checks it blocks', () => {
    const known = { a: 'bug' };
    expect(judge([fail('a'), pass('b')], known).status).toBe('known failure');
    expect(judge([fail('a'), unchecked('b', 'a')], known).status).toBe('known failure');
  });

  it('does not let a known failure hide anything else', () => {
    const known = { a: 'bug' };
    expect(judge([fail('a'), fail('b')], known).status).toBe('fail');
    expect(judge([fail('a'), unchecked('b', 'something else')], known).status).toBe('not checked');
  });

  it('asks for a known failure to be removed once it passes', () => {
    expect(judge([pass('a')], { a: 'bug' }).status).toBe('unexpected pass');
  });

  it('notices a known failure that no longer matches any check', () => {
    const result = judge([pass('b')], { a: 'bug' });
    expect(result.status).toBe('not checked');
    expect(result.checks.find(c => c.label === 'a')).toMatchObject({ status: 'not checked' });
  });
});

describe('the exit code', () => {
  it('is 0 only for passes and known failures, and 2 when nothing ran', () => {
    expect(exitCode(['pass', 'known failure'])).toBe(0);
    for (const bad of ['fail', 'error', 'not checked', 'unexpected pass']) {
      expect(exitCode(['pass', bad])).toBe(1);
    }
    expect(exitCode([])).toBe(2);
  });
});

it("tells Vite's own connection errors from errors of the game", () => {
  expect(isFromDevServer("WebSocket connection to 'ws://127.0.0.1:63872/?token=fzYw' failed: Error in connection establishment")).toBe(true);
  expect(isFromDevServer('[vite] failed to connect to websocket.\nyour current setup:')).toBe(true);
  expect(isFromDevServer('[vite] Internal Server Error\nUnexpected token')).toBe(false);
  expect(isFromDevServer('Uncaught TypeError: x is undefined')).toBe(false);
});
