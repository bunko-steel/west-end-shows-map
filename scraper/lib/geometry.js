/**
 * Geometry helpers for OpenStreetMap data. A point is [lat, lng] in degrees.
 */

const EARTH_RADIUS_METRES = 6371000;
export const METRES_PER_DEGREE = (EARTH_RADIUS_METRES * Math.PI) / 180;

// Must match COORDINATE_SCALE in web/src/map/projection.js.
const COORDINATE_SCALE = 1e6;

const toRadians = (degrees) => (degrees * Math.PI) / 180;

// Degrees of longitude get narrower away from the equator, so shrink them.
export function distanceMetres(lat1, lng1, lat2, lng2) {
  const dLat = (lat2 - lat1) * METRES_PER_DEGREE;
  const dLng =
    (lng2 - lng1) * METRES_PER_DEGREE * Math.cos(toRadians((lat1 + lat2) / 2));
  return Math.hypot(dLat, dLng);
}

const metresPerLngDegree = ({ minLat, maxLat }) =>
  METRES_PER_DEGREE * Math.cos(toRadians((minLat + maxLat) / 2));

/** [lat, lng] to flat [x, y] metres from the map's south-west corner. */
export const toMetres = ([lat, lng], bounds) => [
  (lng - bounds.minLng) * metresPerLngDegree(bounds),
  (lat - bounds.minLat) * METRES_PER_DEGREE,
];

export const fromMetres = ([x, y], bounds) => [
  bounds.minLat + y / METRES_PER_DEGREE,
  bounds.minLng + x / metresPerLngDegree(bounds),
];

export const toPoints = (geometry) => geometry.map((p) => [p.lat, p.lon]);

/**
 * Overpass writes null for way nodes outside the requested box. Joining across
 * a null would draw a false straight line, so split into separate runs.
 */
export function splitOnNulls(geometry) {
  const runs = [[]];
  for (const point of geometry) {
    if (point) runs.at(-1).push([point.lat, point.lon]);
    else runs.push([]);
  }
  return runs.filter((run) => run.length >= 2);
}

export const samePoint = (a, b) =>
  Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;

export const isClosed = (points) =>
  points.length >= 4 && samePoint(points[0], points.at(-1));

/** Joins segments end to end wherever their endpoints match exactly. */
export function chainSegments(segments) {
  const remaining = segments.map((s) => [...s]);
  const chains = [];

  while (remaining.length > 0) {
    let chain = remaining.shift();
    let extended = true;
    while (extended && !isClosed(chain)) {
      extended = false;
      for (let i = 0; i < remaining.length; i++) {
        const seg = remaining[i];
        if (samePoint(chain.at(-1), seg[0])) {
          chain = chain.concat(seg.slice(1));
        } else if (samePoint(chain.at(-1), seg.at(-1))) {
          chain = chain.concat([...seg].reverse().slice(1));
        } else if (samePoint(chain[0], seg.at(-1))) {
          chain = seg.slice(0, -1).concat(chain);
        } else if (samePoint(chain[0], seg[0])) {
          chain = [...seg].reverse().slice(0, -1).concat(chain);
        } else {
          continue;
        }
        remaining.splice(i, 1);
        extended = true;
        break;
      }
    }
    chains.push(chain);
  }
  return chains;
}

// The four sides of the box: which axis, where, and which side is inside.
const boxSides = (b) => [
  { axis: 1, limit: b.minLng, inside: (p) => p[1] >= b.minLng },
  { axis: 1, limit: b.maxLng, inside: (p) => p[1] <= b.maxLng },
  { axis: 0, limit: b.minLat, inside: (p) => p[0] >= b.minLat },
  { axis: 0, limit: b.maxLat, inside: (p) => p[0] <= b.maxLat },
];

function crossing(a, b, { axis, limit }) {
  const t = (limit - a[axis]) / (b[axis] - a[axis]);
  const point = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  point[axis] = limit;
  return point;
}

/** Sutherland-Hodgman: cuts a closed shape to the box, following its edges. */
export function clipPolygon(ring, bounds) {
  let output = ring;
  for (const side of boxSides(bounds)) {
    const input = output;
    output = [];
    input.forEach((current, i) => {
      const previous = input.at(i - 1);
      const isIn = side.inside(current);
      if (isIn !== side.inside(previous)) {
        output.push(crossing(previous, current, side));
      }
      if (isIn) output.push(current);
    });
  }
  return output;
}

/** Cuts an open line to the box. Can give several pieces if it re-enters. */
export function clipLine(points, bounds) {
  let pieces = [points];
  for (const side of boxSides(bounds)) {
    pieces = pieces.flatMap((piece) => {
      const runs = [];
      let run = [];
      piece.forEach((current, i) => {
        const isIn = side.inside(current);
        if (i > 0 && isIn !== side.inside(piece[i - 1])) {
          run.push(crossing(piece[i - 1], current, side));
          if (!isIn) {
            runs.push(run);
            run = [];
          }
        }
        if (isIn) run.push(current);
      });
      runs.push(run);
      return runs.filter((r) => r.length >= 2);
    });
  }
  return pieces;
}

/** Positive or negative depending on which way round the points run. */
export function signedAreaSquareMetres(ring) {
  const lngScale = Math.cos(toRadians(ring[0][0]));
  let sum = 0;
  ring.forEach(([lat, lng], i) => {
    const [prevLat, prevLng] = ring.at(i - 1);
    // Offsets from the first point keep the numbers small and accurate.
    sum +=
      (prevLng - ring[0][1]) * (lat - ring[0][0]) -
      (lng - ring[0][1]) * (prevLat - ring[0][0]);
  });
  return (sum / 2) * METRES_PER_DEGREE ** 2 * lngScale;
}

function isInside([lat, lng], ring) {
  let inside = false;
  ring.forEach(([latA, lngA], i) => {
    const [latB, lngB] = ring.at(i - 1);
    if (latA > lat !== latB > lat) {
      const crossing = lngA + ((lat - latA) / (latB - latA)) * (lngB - lngA);
      if (lng < crossing) inside = !inside;
    }
  });
  return inside;
}

const SAMPLES = 24;

/** Whether a line runs over a closed shape anywhere along its length. */
export function passesThrough(line, ring) {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    for (let step = 0; step <= SAMPLES; step++) {
      const t = step / SAMPLES;
      const point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (isInside(point, ring)) return true;
    }
  }
  return false;
}

function distanceToSegment(p, a, b) {
  const lngScale = Math.cos(toRadians(a[0]));
  const flat = ([lat, lng]) => [
    (lng - a[1]) * lngScale * METRES_PER_DEGREE,
    (lat - a[0]) * METRES_PER_DEGREE,
  ];
  const [px, py] = flat(p);
  const [bx, by] = flat(b);
  const lengthSq = bx * bx + by * by;
  const t = lengthSq
    ? Math.max(0, Math.min(1, (px * bx + py * by) / lengthSq))
    : 0;
  return Math.hypot(px - t * bx, py - t * by);
}

/** Douglas-Peucker: drops points that change the shape by under `tolerance` m. */
export function simplify(points, tolerance) {
  if (points.length <= 2) return points;
  let farthest = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const distance = distanceToSegment(points[i], points[0], points.at(-1));
    if (distance > farthest) [farthest, index] = [distance, i];
  }
  if (farthest <= tolerance) return [points[0], points.at(-1)];
  return [
    ...simplify(points.slice(0, index + 1), tolerance).slice(0, -1),
    ...simplify(points.slice(index), tolerance),
  ];
}

/**
 * Packs points as [lat, lng, dLat, dLng, dLat, dLng, ...] in millionths of a
 * degree (about 10 cm), starting from the map's south-west corner. Small whole
 * numbers make the file far smaller. web/src/map/projection.js unpacks it.
 */
export function encodePoints(points, bounds) {
  const packed = [];
  let previous = [0, 0];
  for (const [lat, lng] of points) {
    const current = [
      Math.round((lat - bounds.minLat) * COORDINATE_SCALE),
      Math.round((lng - bounds.minLng) * COORDINATE_SCALE),
    ];
    const step = [current[0] - previous[0], current[1] - previous[1]];
    if (packed.length > 0 && step[0] === 0 && step[1] === 0) continue;
    packed.push(...step);
    previous = current;
  }
  return packed;
}
