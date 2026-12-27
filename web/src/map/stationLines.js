import { project } from "./projection";

// Closest point on a finite line segment (x1,y1)-(x2,y2) to (px,py),
// clamped to the segment rather than the infinite line it sits on.
function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy;
  // Degenerate (zero-length) segment - treat it as a single point.
  const t =
    lengthSq === 0
      ? 0
      : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSq));
  return Math.hypot(px - x1 - t * dx, py - y1 - t * dy);
}

// The scraper bends lines to run exactly through their own stations, so any
// line this close stops there. Others passing nearby are at least 1 m away.
const ON_LINE_METRES = 0.5;

function runsThrough(points, x, y) {
  for (let i = 0; i < points.length - 2; i += 2) {
    const distance = distanceToSegment(
      x,
      y,
      points[i],
      points[i + 1],
      points[i + 2],
      points[i + 3]
    );
    if (distance < ON_LINE_METRES) return true;
  }
  return false;
}

/** Places each station on the map, with the names of the lines that stop there. */
export function placeStations(stations, tubeLines) {
  return stations.map(({ id, name, lat, lng }) => {
    const { x, y } = project(lat, lng);
    const lines = tubeLines
      .filter((line) => line.segments.some((points) => runsThrough(points, x, y)))
      .map((line) => line.name);
    return { id, name, x, y, lines };
  });
}
