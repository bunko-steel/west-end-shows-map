/**
 * Camera maths. No React or DOM in here, just numbers in and numbers out.
 *
 * A view is { x, y, k }: a world point (metres) appears on screen at
 * (point * k + x or y). A size is { width, height } in CSS pixels.
 */

import { world } from "./projection";

// Close enough to separate the Lyric and Apollo, which are 15 m apart.
const MAX_SCALE = 5;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/** The smallest scale is the one where the map only just covers the window. */
export function getScaleLimits(size) {
  const min = Math.max(size.width / world.width, size.height / world.height);
  // On a gigantic window, covering it matters more than the usual maximum.
  return { min, max: Math.max(MAX_SCALE, min) };
}

/**
 * THE MAP COVERAGE RULE: the visible area always sits inside the map data.
 * Every view must come through here before it is drawn.
 */
export function constrainView(view, size) {
  const { min, max } = getScaleLimits(size);
  const k = clamp(view.k, min, max);
  return {
    k,
    x: clamp(view.x, size.width - world.width * k, 0),
    y: clamp(view.y, size.height - world.height * k, 0),
  };
}

export function getCentre(view, size) {
  return {
    x: (size.width / 2 - view.x) / view.k,
    y: (size.height / 2 - view.y) / view.k,
  };
}

/** A view of `centre` at scale `k`, moved only as far as coverage requires. */
export function viewFromCentre(centre, k, size) {
  const { min, max } = getScaleLimits(size);
  const scale = clamp(k, min, max);
  return constrainView(
    {
      k: scale,
      x: size.width / 2 - centre.x * scale,
      y: size.height / 2 - centre.y * scale,
    },
    size
  );
}

// Room for the chosen building and its label, which can be to either side.
const CLEARANCE = { side: 90, above: 40 };
const NO_GAP = { side: 0, above: 0 };

const toScreen = (point, { x, y, k }) => ({
  x: point.x * k + x,
  y: point.y * k + y,
});

const isUnder = ({ x, y }, box, gap) =>
  x > box.left - gap.side &&
  x < box.right + gap.side &&
  y > box.top - gap.above &&
  y < box.bottom + gap.above;

/** Whether a world point is on screen and not under a box (the open ticket). */
export function isInSight(point, box, view, size) {
  const { x, y } = toScreen(point, view);
  const isOnScreen = x > 0 && x < size.width && y > 0 && y < size.height;
  return isOnScreen && !isUnder({ x, y }, box, NO_GAP);
}

/** Pans just enough to bring a world point inside the given margins. */
export function panInside(point, margins, view, size) {
  const { x, y } = toScreen(point, view);
  const right = size.width - margins.right;
  const bottom = size.height - margins.bottom;
  const dx = Math.max(margins.left - x, Math.min(right - x, 0));
  const dy = Math.max(margins.top - y, Math.min(bottom - y, 0));
  if (dx === 0 && dy === 0) return view;
  return constrainView({ k: view.k, x: view.x + dx, y: view.y + dy }, size);
}

/**
 * The shortest pan that brings a world point out from under a box: upwards, or
 * to whichever side has room. Returns the same view if it is already clear.
 * A point near the map's bottom edge may have too little map below it to go up
 * far enough. Then this also zooms in, by just enough to make room.
 */
export function panClearOf(point, box, margins, view, size) {
  const from = toScreen(point, view);
  if (!isUnder(from, box, CLEARANCE)) return view;

  const pans = [
    { dx: 0, dy: box.top - CLEARANCE.above - from.y },
    { dx: box.right + CLEARANCE.side - from.x, dy: 0 },
    { dx: box.left - CLEARANCE.side - from.x, dy: 0 },
  ].map(({ dx, dy }) => {
    const next = constrainView(
      { k: view.k, x: view.x + dx, y: view.y + dy },
      size
    );
    const to = toScreen(point, next);
    return {
      next,
      distance: Math.hypot(to.x - from.x, to.y - from.y),
      isClear:
        // Half a pixel's grace, for rounding
        Math.hypot(to.x - from.x - dx, to.y - from.y - dy) < 0.5 &&
        to.x >= margins.left - 0.5 &&
        to.x <= size.width - margins.right + 0.5 &&
        to.y >= margins.top - 0.5,
    };
  });
  const clear = pans
    .filter((pan) => pan.isClear)
    .sort((a, b) => a.distance - b.distance);
  if (clear.length > 0) return clear[0].next;

  const y = box.top - CLEARANCE.above;
  const k = clamp(
    (size.height - y) / (world.height - point.y),
    view.k,
    getScaleLimits(size).max
  );
  return constrainView({ k, x: from.x - point.x * k, y: y - point.y * k }, size);
}

// Room for the title and drawer (above, or above and below on phones).
const BOX_MARGINS = { top: 92, bottom: 60, sides: 0.075 };

// The furthest out the map may open. On a phone, fitting everything in would
// make the theatres tiny and leave most without a name.
const MIN_OPENING_SCALE = 0.36;

/**
 * The opening view: a world box, clear of the title and drawer. If it would be
 * too small, this opens closer in on the middle of the theatres, and those
 * around the outside are off screen.
 */
export function viewFromBox(box, size) {
  const { top, bottom, sides } = BOX_MARGINS;
  const scales = {
    x: (size.width * (1 - 2 * sides)) / (box.maxX - box.minX),
    y: Math.max(size.height - top - bottom, 1) / (box.maxY - box.minY),
  };
  const k = Math.max(Math.min(scales.x, scales.y), MIN_OPENING_SCALE);
  const centre = {
    x: scales.x < k ? box.middle.x : (box.minX + box.maxX) / 2,
    y:
      (scales.y < k ? box.middle.y : (box.minY + box.maxY) / 2) -
      (top - bottom) / 2 / k,
  };
  return viewFromCentre(centre, k, size);
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  return (sorted[Math.floor(middle)] + sorted[Math.ceil(middle) - 1]) / 2;
}

/** The box around most points, leaving out the share that lies farthest away. */
export function getCoreBox(points, leaveOut = 0.05) {
  const midX = median(points.map((p) => p.x));
  const midY = median(points.map((p) => p.y));
  const distance = (p) => Math.hypot(p.x - midX, p.y - midY);
  const core = [...points]
    .sort((a, b) => distance(a) - distance(b))
    .slice(0, Math.ceil(points.length * (1 - leaveOut)));
  const xs = core.map((p) => p.x);
  const ys = core.map((p) => p.y);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
    middle: { x: midX, y: midY },
  };
}
