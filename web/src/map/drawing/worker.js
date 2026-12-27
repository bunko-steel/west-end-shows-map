/** Draws the map away from the page, so that drawing never holds it up. */

import { runJob } from "./runJob";

// Never import anything here that a theme's map style also uses. The build would
// put it in this file, and the style would then import this file to get at it.
// Safari 18 runs it a second time when that happens, and the new copy, with no
// map data, takes over the messages: the map never appeared.
const starting = import("./tileRenderer").then(({ createTileRenderer }) =>
  createTileRenderer()
);

const reportError = (error, id) =>
  self.postMessage({
    id,
    step: error.step ?? "tile",
    error: String(error?.message ?? error),
  });

// Replies with neither a result nor an error only show that it is alive.
starting.then(
  () => self.postMessage({ hasStarted: true }),
  (error) => reportError(Object.assign(error, { step: "start" }))
);
try {
  const reportFile = () => self.postMessage({});
  new PerformanceObserver(reportFile).observe({ type: "resource" });
} catch {
  // An older browser. The other replies are enough.
}

self.onmessage = async ({ data: { id, job, details } }) => {
  const onDrawing = () => self.postMessage({ id, isDrawing: true });
  try {
    const canvas = await runJob(starting, { job, details }, onDrawing);
    const result = canvas?.transferToImageBitmap();
    self.postMessage({ id, isDone: true, result }, result ? [result] : []);
  } catch (error) {
    reportError(error, id);
  }
};
