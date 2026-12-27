/**
 * Asks for tiles without caring where they are drawn: in a worker, or in the
 * page if the browser can't draw in one.
 */

const canUseWorker = () =>
  typeof Worker !== "undefined" &&
  typeof OffscreenCanvas !== "undefined" &&
  typeof OffscreenCanvas.prototype.transferToImageBitmap === "function";

function createWorkerSource(onUnavailable) {
  const worker = new Worker(new URL("./drawing/worker.js", import.meta.url), {
    type: "module",
  });
  const waiting = new Map();
  let nextId = 0;
  worker.onmessage = ({ data: { id, result, error } }) => {
    const { resolve, reject } = waiting.get(id);
    waiting.delete(id);
    if (error) reject(new Error(error));
    else resolve(result);
  };
  // The worker itself couldn't start: not the same as a failed drawing.
  worker.onerror = (event) => {
    event.preventDefault();
    onUnavailable([...waiting.values()]);
  };
  const ask = (job, details) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      waiting.set(id, { job, details, resolve, reject });
      worker.postMessage({ id, job, details });
    });
  return {
    load: (files) => ask("load", files),
    draw: (request) => ask("draw", request),
    destroy: () => worker.terminate(),
  };
}

function createPageSource() {
  const ready = import("./drawing/tileRenderer").then(({ createTileRenderer }) =>
    createTileRenderer()
  );
  // Between frames, so the page can still respond while the map is drawn.
  const pause = () => new Promise((resolve) => setTimeout(resolve, 8));
  return {
    load: async (files) => (await ready).load(files),
    draw: async (request) => {
      await pause();
      return (await ready).draw(request);
    },
    destroy() {},
  };
}

export function createTileSource() {
  let source;
  const usePage = (unfinished) => {
    source.destroy();
    source = createPageSource();
    for (const { job, details, resolve, reject } of unfinished) {
      source[job](details).then(resolve, reject);
    }
  };
  source = canUseWorker() ? createWorkerSource(usePage) : createPageSource();
  return {
    load: (files) => source.load(files),
    draw: (request) => source.draw(request),
    destroy: () => source.destroy(),
  };
}
