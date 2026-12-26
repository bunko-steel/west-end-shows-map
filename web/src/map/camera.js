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

// Room for the title and drawer (above, or above and below on phones).
const BOX_MARGINS = { top: 76, bottom: 60, sides: 0.075 };

/** The opening view: a world box, clear of the title and drawer. */
export function viewFromBox(box, size) {
  const { top, bottom, sides } = BOX_MARGINS;
  const k = Math.min(
    (size.width * (1 - 2 * sides)) / (box.maxX - box.minX),
    Math.max(size.height - top - bottom, 1) / (box.maxY - box.minY)
  );
  const centre = {
    x: (box.minX + box.maxX) / 2,
    y: (box.minY + box.maxY) / 2 - (top - bottom) / 2 / k,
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
  };
}
