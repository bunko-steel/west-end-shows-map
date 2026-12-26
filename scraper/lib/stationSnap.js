/**
 * Makes tube lines run through their station markers.
 *
 * OpenStreetMap puts a station's point at its building, which can be 100 m from
 * the platforms. Accurate, but on this map the marker looks lost. So each
 * marker moves to where its lines come closest to meeting, and the lines then
 * bend slightly to pass through it. Like stretching a rubber sheet, the bend
 * fades out with distance. Each line has its own sheet, because lines meeting
 * from two sides would crumple a shared one. Lines on the same track stop at
 * the same stations, so they still bend alike.
 *
 * Points here are [x, y] in metres.
 */

const MAX_TRACK_DISTANCE = 250; // a line farther off belongs to another station
// How firmly an interchange stays put, compared with the pull of one line.
const STATION_WEIGHT = 0.5;
const BEND_RADIUS = 450; // how far from a station its lines may be moved
const DENSIFY_METRES = 15; // long straight pieces need points to bend at

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function nearestOnLine(point, line) {
  let best = { distance: Infinity };
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const lengthSq = dx * dx + dy * dy;
    const t = lengthSq
      ? ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / lengthSq
      : 0;
    const clamped = Math.max(0, Math.min(1, t));
    const at = [a[0] + clamped * dx, a[1] + clamped * dy];
    const d = distance(point, at);
    if (d < best.distance) best = { distance: d, at, index: i };
  }
  return best;
}

function nearestOnTrack(point, track) {
  return track
    .map((line) => nearestOnLine(point, line))
    .reduce((best, next) => (next.distance < best.distance ? next : best));
}

/** The average of the spots, held back a little by the station's real place. */
const pullTowards = (spots, station) =>
  [0, 1].map(
    (axis) =>
      (spots.reduce((sum, spot) => sum + spot[axis], 0) +
        station[axis] * STATION_WEIGHT) /
      (spots.length + STATION_WEIGHT)
  );

/** Where a station's tracks come closest to meeting, and that spot on each. */
function findMeetingPoint(routes, start) {
  let marker = start;
  let nearest = [];
  for (let i = 0; i < 40; i++) {
    nearest = routes.map(({ line, track }) => ({
      line,
      spot: nearestOnTrack(marker, track).at,
    }));
    // Lines on the same track count once.
    const spots = nearest
      .map(({ spot }) => spot)
      .filter((a, n, all) => all.findIndex((b) => distance(a, b) < 1) === n);
    // On a single line, sliding the marker onto it is enough. No bend needed.
    marker = spots.length === 1 ? spots[0] : pullTowards(spots, start);
  }
  return { marker, nearest };
}

// Wendland's function: 1 at the centre, fading smoothly to 0 at the radius.
function influence(metres) {
  const r = metres / BEND_RADIUS;
  return r >= 1 ? 0 : (1 - r) ** 4 * (4 * r + 1);
}

/** Solves matrix * x = values by Gaussian elimination, for x and y at once. */
function solve(matrix, values) {
  const rows = matrix.map((row, i) => [...row, ...values[i]]);
  const n = rows.length;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(rows[r][col]) > Math.abs(rows[pivot][col])) pivot = r;
    }
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = rows[r][col] / rows[col][col];
      for (let c = col; c < n + 2; c++) rows[r][c] -= factor * rows[col][c];
    }
  }
  return rows.map((row, i) => [row[n] / row[i], row[n + 1] / row[i]]);
}

/** Returns a function that moves every pin's `from` exactly to its `to`. */
function createSheet(pins) {
  const weights = solve(
    pins.map((a) => pins.map((b) => influence(distance(a.from, b.from)))),
    pins.map(({ from, to }) => [to[0] - from[0], to[1] - from[1]])
  );
  return (point) => {
    const moved = [...point];
    pins.forEach(({ from }, i) => {
      const amount = influence(distance(point, from));
      moved[0] += amount * weights[i][0];
      moved[1] += amount * weights[i][1];
    });
    return moved;
  };
}

function densify(line) {
  return line.flatMap((point, i) => {
    if (i === 0) return [point];
    const from = line[i - 1];
    const steps = Math.ceil(distance(from, point) / DENSIFY_METRES);
    return Array.from({ length: steps }, (_, s) => [
      from[0] + ((point[0] - from[0]) * (s + 1)) / steps,
      from[1] + ((point[1] - from[1]) * (s + 1)) / steps,
    ]);
  });
}

/** Cuts a line at each pin on it, so simplifying can't shift it off there. */
function splitAtPins(line, pins) {
  let pieces = [line];
  for (const { from } of pins) {
    pieces = pieces.flatMap((piece) => {
      const { distance: gap, at, index } = nearestOnLine(from, piece);
      if (gap > 0.01) return [piece];
      return [
        [...piece.slice(0, index), at],
        [at, ...piece.slice(index)],
      ].filter((part) => part.length > 2 || distance(part[0], part[1]) > 0.01);
    });
  }
  return pieces;
}

/**
 * The routes that serve a station. OpenStreetMap usually lists a
 * station's lines. Where it doesn't, any line with a stop close by counts.
 * (Stops alone aren't enough: a few are missing from the route data.)
 */
function findRoutes({ point, lineNames }, routes) {
  const listed = routes.filter(
    ({ line, track }) =>
      lineNames.includes(line) &&
      nearestOnTrack(point, track).distance <= MAX_TRACK_DISTANCE
  );
  const stopping = routes.filter(({ stops }) =>
    stops.some((stop) => distance(stop, point) <= MAX_TRACK_DISTANCE)
  );
  return listed.length > 0 ? listed : stopping;
}

/**
 * @param stations [{ name, point, lineNames }]
 * @param routes [{ line, track: lines, stops: points }], one direction of each
 * @returns markers (one point per station) and bendLine(name, line) => lines
 */
export function snapStations(stations, routes) {
  const pinsByLine = new Map(routes.map(({ line }) => [line, []]));
  const markers = stations.map((station) => {
    const { name, point } = station;
    const serving = findRoutes(station, routes);
    if (serving.length === 0) {
      console.warn(`  ${name}: no line runs here, so it was not moved`);
      return point;
    }
    const { marker, nearest } = findMeetingPoint(serving, point);
    for (const { line, spot } of nearest) {
      const pins = pinsByLine.get(line);
      if (pins.some(({ from }) => distance(from, spot) < 1)) continue;
      pins.push({ from: spot, to: marker });
    }
    const bend = Math.max(...nearest.map(({ spot }) => distance(spot, marker)));
    const shift = distance(point, marker);
    if (bend > 40 || shift > 60) {
      console.log(
        `  ${name}: marker moved ${Math.round(shift)} m, ` +
          `lines bent by up to ${Math.round(bend)} m`
      );
    }
    return marker;
  });

  const sheets = new Map();
  for (const [line, pins] of pinsByLine) sheets.set(line, createSheet(pins));
  const bendLine = (name, line) =>
    splitAtPins(line, pinsByLine.get(name)).map((piece) =>
      densify(piece).map(sheets.get(name))
    );
  return { markers, bendLine };
}
