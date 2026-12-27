/**
 * Time limits for loading. They measure how long nothing at all has arrived,
 * not how long a step takes, so a slow connection isn't cut off.
 */

const TICK_MS = 250;
const running = new Set();

/** Something arrived or got done, so whatever is waiting may wait longer. */
export const noteProgress = () => running.forEach((timer) => (timer.waited = 0));

// Files of the site itself, but not photos, which can come and go all the while.
try {
  new PerformanceObserver((list) => {
    const isOurs = ({ name }) => /\/assets\/.*\.(js|css|json)$/.test(name);
    if (list.getEntries().some(isOurs)) noteProgress();
  }).observe({ type: "resource" });
} catch {
  // An older browser. The other signs of progress are enough.
}

export class StallError extends Error {
  constructor(limitMs) {
    super(`nothing happened for ${limitMs / 1000} seconds`);
    this.name = "StallError";
  }
}

/** Calls onStall() once, after limitMs without progress. Returns a stop(). */
export function startStallTimer(limitMs, onStall) {
  const timer = { waited: 0 };
  let last = performance.now();
  const stop = () => {
    clearInterval(interval);
    running.delete(timer);
  };
  const interval = setInterval(() => {
    const now = performance.now();
    // A sleeping laptop or background tab makes one long gap. It isn't a stall.
    timer.waited += Math.min(now - last, 2 * TICK_MS);
    last = now;
    if (timer.waited < limitMs) return;
    stop();
    onStall();
  }, TICK_MS);
  running.add(timer);
  return stop;
}

/** The same promise, but rejected if it stalls. */
export function withStallLimit(promise, limitMs) {
  return new Promise((resolve, reject) => {
    const stop = startStallTimer(limitMs, () => reject(new StallError(limitMs)));
    promise.then(resolve, reject).finally(stop);
  });
}
