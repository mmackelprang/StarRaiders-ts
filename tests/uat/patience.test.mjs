import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { untilStuck } from '../../uat/lib/patience.mjs';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const never = new Promise(() => {});

it('passes on what the work returns or throws', async () => {
  await expect(untilStuck(Promise.resolve(3), () => 0)).resolves.toBe(3);
  await expect(untilStuck(Promise.reject(new Error('broken')), () => 0)).rejects.toThrow('broken');
  expect(vi.getTimerCount()).toBe(0);
});

it('gives up when nothing happens', async () => {
  const result = expect(untilStuck(never, () => 5)).rejects.toThrow('Nothing happened for 60 s');
  await vi.advanceTimersByTimeAsync(61_000);
  await result;
});

it('is patient with slow work, but not for ever', async () => {
  let frames = 0;
  let error = null;
  untilStuck(never, () => frames).catch(e => { error = e; });
  for (let i = 0; i < 11; i++) {
    frames++;
    await vi.advanceTimersByTimeAsync(50_000);
    expect(error).toBeNull();
  }
  frames++;
  await vi.advanceTimersByTimeAsync(51_000);
  expect(error?.message).toBe('Not finished after 600 s');
});
