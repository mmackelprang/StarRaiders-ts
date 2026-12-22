const STUCK_MS = 60_000;
const ENDLESS_MS = 600_000;

/**
 * Wait for work, but not for ever. A busy computer only makes a journey slow, so the time without
 * progress counts, not the time it takes. `progress` returns something that changes while it goes on.
 */
export function untilStuck(work, progress, { stuckMs = STUCK_MS, endlessMs = ENDLESS_MS } = {}) {
  let timer;
  const watch = new Promise((_, reject) => {
    const started = Date.now();
    let last = progress();
    let since = started;
    timer = setInterval(() => {
      const now = Date.now();
      const current = progress();
      if (current !== last) [last, since] = [current, now];
      if (now - since >= stuckMs) reject(new Error(`Nothing happened for ${stuckMs / 1000} s`));
      else if (now - started >= endlessMs) reject(new Error(`Not finished after ${endlessMs / 1000} s`));
    }, 1000);
  });
  return Promise.race([work, watch]).finally(() => clearInterval(timer));
}
