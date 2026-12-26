import { projectPoint } from "./projection";

// How far, in canvas pixels, a station's label sits from the line it's
// attached to - just enough that the rotated text doesn't sit on top of
// the stroke itself.
const LABEL_OFFSET = 8;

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
 * For each station, finds the closest point on any tube line's geometry
 * and the line's local direction there, so the station's name can be
 * rendered right on the line - matching how transit maps like AMAP label
 * stations - rather than as a separate pin floating nearby.
 *
 * Deliberately works in already-projected canvas pixels rather than raw
 * lat/lng: project.js corrects for longitude degrees being "narrower"
 * than latitude degrees at London's latitude when it sizes the canvas, so
 * an angle computed from raw lat/lng deltas wouldn't match the actual
 * on-screen angle of the line. Projecting first sidesteps re-deriving
 * that correction here - it's just plain 2D geometry from that point on.
 *
 * Doesn't attempt to resolve label-to-label collisions between stations,
 * or between a station and a theatre label - only positions each one
 * relative to its own line.
 */
export function projectStationsOntoLines(
  stations,
  tubeLines,
  worldBounds,
  worldCanvas
) {
  // Project every line's geometry once, up front, rather than
  // re-projecting the same points for every station tested against them.
  const projectedLines = tubeLines.map((line) => ({
    id: line.id,
    segments: line.segments.map((segment) =>
      segment.map(([lat, lng]) =>
        projectPoint(lat, lng, worldBounds, worldCanvas)
      )
    ),
  }));

  return stations.map((station) => {
    const stationPoint = projectPoint(
      station.lat,
      station.lng,
      worldBounds,
      worldCanvas
    );

    let best = null;
    for (const line of projectedLines) {
      for (const segment of line.segments) {
        for (let i = 0; i < segment.length - 1; i++) {
          const p1 = segment[i];
          const p2 = segment[i + 1];
          const candidate = pointToSegmentDistance(
            stationPoint.x,
            stationPoint.y,
            p1.x,
            p1.y,
            p2.x,
            p2.y
          );
          if (!best || candidate.distance < best.distance) best = candidate;
        }
      }
    }

    // No tube geometry at all - shouldn't happen with real data, but
    // falls back to the station's own point with no rotation rather than
    // crashing.
    if (!best) {
      return {
        ...station,
        stationX: stationPoint.x,
        stationY: stationPoint.y,
        labelX: stationPoint.x,
        labelY: stationPoint.y,
        angleDeg: 0,
      };
    }

    // Angle of the line at the closest point, kept within [-90, 90] so
    // the label always reads left-to-right rather than upside down.
    let angleDeg = (Math.atan2(best.dy, best.dx) * 180) / Math.PI;
    if (angleDeg > 90) angleDeg -= 180;
    if (angleDeg < -90) angleDeg += 180;

    // Perpendicular to the line, flipped so it always points "up" on
    // screen - keeps labels consistently above their line rather than
    // alternating sides depending on which way a given segment happens
    // to be wound.
    const length = Math.hypot(best.dx, best.dy) || 1;
    let perpX = -best.dy / length;
    let perpY = best.dx / length;
    if (perpY > 0) {
      perpX = -perpX;
      perpY = -perpY;
    }

    return {
      ...station,
      stationX: stationPoint.x,
      stationY: stationPoint.y,
      labelX: best.x + perpX * LABEL_OFFSET,
      labelY: best.y + perpY * LABEL_OFFSET,
      angleDeg,
    };
  });
}
