/**
 * Where the chosen place's label goes. Unlike the other names, it must always
 * be seen, so it can change sides or slide along while the map is moved. Numbers
 * only, no DOM. A box is { left, top, right, bottom } in screen pixels.
 */

const SCREEN_MARGIN = 8; // px kept between the label and the window's edge
const CORNER = 14; // px. The pointer stays this far from the label's ends.
// Covering a theatre is a lot worse than not having the first choice of side.
const COVERED_COST = 10;
const STAY_PUT = 15; // so that it doesn't hop between two sides much the same

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

const getOverlap = (a, b) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** How far a label above or below its building must slide to stay on screen. */
export function getSlide(spot, view, size) {
  if (spot.side === "right" || spot.side === "left") return 0;
  const left = spot.x - spot.halfWidth + view.x;
  const right = spot.x + spot.halfWidth + view.x;
  const most = Math.max(0, spot.halfWidth - CORNER);
  const slide =
    Math.max(SCREEN_MARGIN - left, 0) ||
    Math.min(size.width - SCREEN_MARGIN - right, 0);
  return clamp(slide, -most, most);
}

/**
 * @param {object[]} spots - from layoutOverlay(), best first
 * @param {object[]} obstacles - boxes of the title, drawer, ticket and so on
 * @param {string|null} currentSide - kept while nothing is in its way
 */
export function pickSpot(spots, view, size, obstacles, currentSide) {
  let best = null;
  spots.forEach((spot, i) => {
    const x = spot.x + view.x + getSlide(spot, view, size);
    const y = spot.y + view.y;
    const box = {
      left: x - spot.halfWidth,
      right: x + spot.halfWidth,
      top: y - spot.halfHeight,
      bottom: y + spot.halfHeight,
    };
    const area = 4 * spot.halfWidth * spot.halfHeight;
    const screen = {
      left: SCREEN_MARGIN,
      top: SCREEN_MARGIN,
      right: size.width - SCREEN_MARGIN,
      bottom: size.height - SCREEN_MARGIN,
    };
    const hidden = obstacles.reduce(
      (sum, obstacle) => sum + getOverlap(box, obstacle),
      area - getOverlap(box, screen)
    );
    const cost =
      (hidden > 1 ? 1000 + hidden : 0) +
      spot.covered * COVERED_COST +
      i -
      (spot.side === currentSide ? STAY_PUT : 0);
    if (!best || cost < best.cost) best = { spot, cost };
  });
  return best.spot;
}
