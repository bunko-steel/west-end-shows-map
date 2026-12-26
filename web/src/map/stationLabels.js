import { project } from "./projection";

// Closest point on a finite line segment (x1,y1)-(x2,y2) to (px,py),
// clamped to the segment rather than the infinite line it sits on.
function pointToSegmentDistance(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy;
  // Degenerate (zero-length) segment - treat it as a single point.
  const t =
    lengthSq === 0
      ? 0
      : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSq));
  const x = x1 + t * dx;
  const y = y1 + t * dy;
  return { distance: Math.hypot(px - x, py - y), x, y, dx, dy };
}

/**
 * Finds the closest point on any tube line to each station, and the line's
 * angle there, so the name can run along the line as it does on transit maps.
 */
export function attachStationsToLines(stations, tubeLines) {
  return stations.map(({ id, name, lat, lng }) => {
    const { x, y } = project(lat, lng);

    // Without any line nearby, the name sits level at the station itself.
    let best = { distance: Infinity, x, y, dx: 1, dy: 0 };
    for (const line of tubeLines) {
      for (const points of line.segments) {
        for (let i = 0; i < points.length - 2; i += 2) {
          const candidate = pointToSegmentDistance(
            x,
            y,
            points[i],
            points[i + 1],
            points[i + 2],
            points[i + 3]
          );
          if (candidate.distance < best.distance) best = candidate;
        }
      }
    }

    // Keep the angle within [-90, 90] so names are never upside down.
    let angle = Math.atan2(best.dy, best.dx);
    if (angle > Math.PI / 2) angle -= Math.PI;
    if (angle < -Math.PI / 2) angle += Math.PI;

    return { id, name, x, y, lineX: best.x, lineY: best.y, angle };
  });
}
