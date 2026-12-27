/**
 * Asks for tiles without caring where they are drawn, and moves the drawing
 * somewhere else when a place fails or stops replying:
 *
 *   a worker  ->  a second, new worker  ->  the page itself  ->  give up
 *
 * A new worker also forgets any file that couldn't load. Browsers can remember
 * that for as long as the worker or page lives, so asking again there is no use.
 *
 * Jobs that weren't finished move along to the next place. After giving up they
 * wait for restart().
 */

import { noteProgress, StallError, startStallTimer } from "../shared/stallTimer";
import { runJob } from "./drawing/runJob";

const STALL_MS = 5000; // with no reply, and nothing arriving
const TILE_TRIES = 2;
const TILE_RETRY_MS = 300;

const STEPS = {
  start: "starting to draw",
  data: "reading the map data",
  style: "loading the theme’s map style",
  tile: "drawing a tile",
};
const PLACES = { worker: "a worker", page: "the page" };

// Once a file has failed in the page, only opening the page again helps.
let hasPageImportFailed = false;

const canUseWorker = () =>
  typeof Worker !== "undefined" &&
  typeof OffscreenCanvas !== "undefined" &&
  typeof OffscreenCanvas.prototype.transferToImageBitmap === "function";

function openWorker(onReply) {
  const worker = new Worker(new URL("./drawing/worker.js", import.meta.url), {
    type: "module",
  });
  worker.onmessage = ({ data }) => onReply(data);
  // The worker's file is missing, or it crashed.
  worker.onerror = (event) => {
    event.preventDefault();
    onReply({ step: "start", error: event.message || "the worker stopped" });
  };
  return {
    send: (message) => worker.postMessage(message),
    close: () => worker.terminate(),
  };
}

function openPage(onReply) {
  let isClosed = false;
  const starting = import("./drawing/tileRenderer").then(
    ({ createTileRenderer }) => createTileRenderer()
  );
  starting.then(
    () => onReply({ hasStarted: true }),
    (error) => onReply({ step: "start", error })
  );
  // Between frames, so the page can still respond while the map is drawn.
  const pause = () => new Promise((resolve) => setTimeout(resolve, 8));
  return {
    async send({ id, job, details }) {
      await pause();
      if (isClosed) return;
      const onDrawing = () => onReply({ id, isDrawing: true });
      try {
        const result = await runJob(starting, { job, details }, onDrawing);
        onReply({ id, isDone: true, result });
      } catch (error) {
        onReply({ id, step: error.step, error });
      }
    },
    close: () => (isClosed = true),
  };
}

/**
 * @param {(step: string) => void} onFail - nowhere could draw the map. Nothing
 *   more happens until restart().
 */
export function createTileSource({ onFail }) {
  let files = null;
  const jobs = new Map(); // id -> { id, details, isWanted, resolve, reject, ... }
  let nextId = 0;
  let placesLeft = [];
  let place = null;
  let kind = null;
  let hasStarted = false;
  let isLoading = false; // the place is reading the files
  let drawnStyles = new Set(); // those the place has drawn something in
  let stuckOn = null; // the step that failed everywhere
  let isDestroyed = false;
  let isPageSkipped = false;
  let stopWatching = () => {};

  const watch = () => {
    stopWatching();
    const isBusy = !hasStarted || isLoading || jobs.size > 0;
    if (place && isBusy) stopWatching = startStallTimer(STALL_MS, handleStall);
  };

  const close = () => {
    stopWatching();
    place?.close();
    place = null;
  };

  const send = (job) => {
    job.isDrawing = false;
    place.send({ id: job.id, job: "draw", details: job.details });
  };

  const sendFiles = () => {
    isLoading = true;
    place.send({ id: "load", job: "load", details: files });
  };

  const openNext = () => {
    kind = placesLeft.shift();
    hasStarted = false;
    isLoading = false;
    drawnStyles = new Set();
    // Replies can still arrive from a place that has been closed.
    let mine = null;
    const onReply = (reply) => {
      if (mine && place === mine) receive(reply);
      else reply.result?.close?.();
    };
    try {
      mine = kind === "worker" ? openWorker(onReply) : openPage(onReply);
    } catch (error) {
      leavePlace("start", error); // workers are blocked, for example
      return;
    }
    place = mine;
    if (files) {
      sendFiles();
      for (const job of jobs.values()) send(job);
    }
    watch();
  };

  /** This place is no use: tries the next, or gives up. */
  const leavePlace = (step, error) => {
    const isFile = step === "start" || step === "style";
    if (kind === "page" && isFile) hasPageImportFailed = true;
    close();
    const what = `Map: ${STEPS[step]} failed in ${PLACES[kind]}`;
    if (placesLeft.length === 0) {
      giveUp(step, error, what);
      return;
    }
    console.warn(`${what}. Trying ${PLACES[placesLeft[0]]} next.`, error);
    // Meanwhile, because it takes a moment.
    if (isFile) window.pageGuard.reloadIfNew(() => drawnStyles.size === 0 && !isDestroyed);
    openNext();
  };

  const giveUp = async (step, error, what) => {
    close();
    stuckOn = step;
    console.error(`${what}. Giving up.`, error);
    // The page can't try that file again, but it can once it has been reloaded.
    if (isPageSkipped && window.pageGuard.reloadOnce()) return;
    const isNeeded = () => stuckOn !== null && !isDestroyed;
    if (await window.pageGuard.reloadIfNew(isNeeded)) return;
    if (isNeeded()) onFail(step);
  };

  const handleStall = () => {
    // Whichever tile was being drawn may never finish anywhere. In the page it
    // would freeze everything, so it isn't tried again.
    const bad = [...jobs.values()].find((job) => job.isDrawing);
    const error = new StallError(STALL_MS);
    if (bad) {
      jobs.delete(bad.id);
      bad.reject(error);
    }
    const step = !hasStarted ? "start" : isLoading ? "data" : bad ? "tile" : "style";
    leavePlace(step, error);
  };

  const handleBadTile = (job, error) => {
    job.isDrawing = false;
    job.tries++;
    if (job.tries < TILE_TRIES) {
      const mine = place;
      setTimeout(() => {
        if (place === mine && jobs.has(job.id)) send(job);
      }, TILE_RETRY_MS);
    } else if (drawnStyles.has(job.details.styleId)) {
      jobs.delete(job.id);
      job.reject(error);
    } else {
      // Nothing in this theme has worked here, so it isn't the tile that is at fault.
      for (const each of jobs.values()) each.tries = 0;
      leavePlace("tile", error);
    }
  };

  const receive = ({ id, step, error, ...reply }) => {
    noteProgress();
    const job = jobs.get(id);
    if (reply.hasStarted) {
      hasStarted = true;
    } else if (step === "start") {
      leavePlace(step, error);
    } else if (id === "load") {
      isLoading = false;
      // The files themselves are bad, so drawing elsewhere can't help.
      if (error) giveUp(step, error, `Map: ${STEPS[step]} failed`);
    } else if (!job) {
      reply.result?.close?.(); // no longer wanted
    } else if (step === "style") {
      leavePlace(step, error);
    } else if (step === "tile") {
      handleBadTile(job, error);
    } else if (reply.isDrawing) {
      job.isDrawing = true;
    } else if (reply.isDone) {
      drawnStyles.add(job.details.styleId);
      jobs.delete(id);
      job.resolve(reply.result);
    }
    watch();
  };

  const restart = () => {
    close();
    stuckOn = null;
    const all = canUseWorker() ? ["worker", "worker", "page"] : ["page"];
    isPageSkipped = hasPageImportFailed;
    placesLeft = all.filter((next) => next !== "page" || !isPageSkipped);
    for (const job of jobs.values()) job.tries = 0;
    if (placesLeft.length > 0) openNext();
    else giveUp("start", "a file failed earlier", "Map: starting to draw failed");
  };
  restart();

  return {
    /** Starts again from the beginning, as the visitor's own "Try again" does. */
    restart,

    isStuck: () => stuckOn !== null,

    /** Gives it the two map files. */
    load(next) {
      files = next;
      if (place) {
        sendFiles();
        watch();
      } else if (stuckOn === "data") restart(); // these may be better
    },

    /**
     * Resolves with the tile, or with null once isWanted() says no. Rejects if
     * this one tile can't be drawn although others can.
     */
    draw(details, isWanted) {
      return new Promise((resolve, reject) => {
        const job = { id: nextId++, details, isWanted, resolve, reject, tries: 0 };
        jobs.set(job.id, job);
        if (!place) return;
        send(job);
        watch();
      });
    },

    /** Drops the tiles that nobody wants now. */
    prune() {
      for (const job of jobs.values()) {
        if (job.isWanted()) continue;
        jobs.delete(job.id);
        job.resolve(null);
      }
      watch();
    },

    destroy() {
      isDestroyed = true;
      close();
    },
  };
}
