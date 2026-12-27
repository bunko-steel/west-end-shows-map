/**
 * Finds a view that shows a place where nothing covers it: clear of the title,
 * drawer and ticket, and within the map coverage rule. Numbers only, no DOM.
 */

import { constrainView, getScaleLimits } from "./camera";
import { world } from "./projection";

const GRID = 32; // spots tried along each side
const COMFORTABLE = 130; // px of space around the place. More isn't better.
const ENOUGH = 56; // px, room for the chosen building and its label
const LEAST = 40; // px, room for the building. Its label finds a free side.
const NUDGE_GRID = 12; // px between the spots tried for the shortest move
const ZOOM_STEP = 1.25;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

function getClearance(x, y, size, obstacles) {
  let clearance = Math.min(x, y, size.width - x, size.height - y);
  for (const box of obstacles) {
    const dx = Math.max(box.left - x, x - box.right, 0);
    const dy = Math.max(box.top - y, y - box.bottom, 0);
    clearance = Math.min(clearance, Math.hypot(dx, dy));
  }
  return clearance;
}

/** Near the map's edge, coverage limits where on screen a place can appear. */
const getReach = (point, k, size) => ({
  minX: Math.max(0, size.width - (world.width - point.x) * k),
  maxX: Math.min(size.width, point.x * k),
  minY: Math.max(0, size.height - (world.height - point.y) * k),
  maxY: Math.min(size.height, point.y * k),
});

function findBestSpot(point, k, size, obstacles) {
  const { minX, maxX, minY, maxY } = getReach(point, k, size);

  let best = { score: -Infinity };
  for (let i = 0; i <= GRID; i++) {
    for (let j = 0; j <= GRID; j++) {
      const x = minX + ((maxX - minX) * i) / GRID;
      const y = minY + ((maxY - minY) * j) / GRID;
      const clearance = getClearance(x, y, size, obstacles);
      const offCentre = Math.hypot(x - size.width / 2, y - size.height / 2);
      const score = Math.min(clearance, COMFORTABLE) - offCentre * 0.1;
      if (score > best.score) best = { x, y, clearance, score };
    }
  }
  return best;
}

/**
 * @param {{x:number,y:number}} point - world metres
 * @param {number} k - preferred scale. Zooms in further only if it has to.
 * @param {{left,top,right,bottom}[]} obstacles - in screen pixels
 */
export function findClearView(point, k, size, obstacles) {
  const { min, max } = getScaleLimits(size);
  let scale = clamp(k, min, max);
  let best = null;
  for (;;) {
    const spot = findBestSpot(point, scale, size, obstacles);
    if (!best || spot.clearance > best.clearance) best = { ...spot, k: scale };
    if (best.clearance >= ENOUGH || scale === max) break;
    scale = Math.min(scale * ZOOM_STEP, max);
  }
  return constrainView(
    { k: best.k, x: best.x - point.x * best.k, y: best.y - point.y * best.k },
    size
  );
}

/**
 * The shortest pan that brings a place into the open. Gives back the same view
 * if it is there already, and may zoom in if there is nowhere clear.
 */
export function panIntoOpen(point, view, size, obstacles) {
  const { k } = view;
  const from = { x: point.x * k + view.x, y: point.y * k + view.y };
  if (getClearance(from.x, from.y, size, obstacles) >= LEAST) return view;

  const { minX, maxX, minY, maxY } = getReach(point, k, size);
  let best = null;
  for (let x = minX; x <= maxX; x += NUDGE_GRID) {
    for (let y = minY; y <= maxY; y += NUDGE_GRID) {
      const distance = Math.hypot(x - from.x, y - from.y);
      if (best && distance >= best.distance) continue;
      if (getClearance(x, y, size, obstacles) < LEAST) continue;
      best = { x, y, distance };
    }
  }
  if (!best) return findClearView(point, k, size, obstacles);
  return constrainView(
    { k, x: best.x - point.x * k, y: best.y - point.y * k },
    size
  );
}
