/**
 * Decides where markers and labels go at a given zoom.
 *
 * Positions are world points multiplied by the scale, without the pan. The
 * layout therefore changes only when zooming, and labels stay put while you
 * drag. Sizes are in screen pixels, so text stays readable at every zoom.
 */

export const MARKER_SIZE = 12;
const MARKER_SPACING = 14; // centre to centre, so neighbours stay distinct
const STATION_RADIUS = 4;
const MAX_TAP_RADIUS = 22; // a 44px target, the usual comfortable minimum
const THEATRE_LINE_HEIGHT = 18;
const STATION_LINE_HEIGHT = 14;
const HIGHLIGHT_RADIUS = 16; // the ring around a station found by searching
const STATION_LABEL_OFFSET = 13; // from the tube line to the text's centre
const LABEL_GAP = 3;
// One station can have several entrances on the map. Name it once per area.
const REPEAT_NAME_DISTANCE = 160;

/** Whether a filter by production type fades this theatre back. */
export const isFilteredOut = (theatre, shownType) =>
  shownType !== null && theatre.type !== shownType;

/** Nudges markers that would sit on top of each other just far enough apart. */
function spreadMarkers(points) {
  for (let pass = 0; pass < 24; pass++) {
    let moved = false;
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const a = points[i];
        const b = points[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.hypot(dx, dy) || 0.01;
        if (distance >= MARKER_SPACING - 0.05) continue;
        const push = (MARKER_SPACING - distance) / 2 / distance;
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
        moved = true;
      }
    }
    if (!moved) break;
  }
}

function nearestDistance(point, others) {
  let nearest = Infinity;
  for (const other of others) {
    if (other === point) continue;
    nearest = Math.min(
      nearest,
      Math.hypot(point.x - other.x, point.y - other.y)
    );
  }
  return nearest;
}

function makeBox(x, y, width, height, angle = 0) {
  return {
    x,
    y,
    halfWidth: width / 2,
    halfHeight: height / 2,
    angle,
    cos: Math.cos(angle),
    sin: Math.sin(angle),
  };
}

// Half the length of a box's shadow when projected onto a direction.
function reach(box, dx, dy) {
  return (
    box.halfWidth * Math.abs(box.cos * dx + box.sin * dy) +
    box.halfHeight * Math.abs(box.cos * dy - box.sin * dx)
  );
}

/** Two rotated boxes overlap unless some box side separates them. */
function overlaps(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const directions = [
    [a.cos, a.sin],
    [-a.sin, a.cos],
    [b.cos, b.sin],
    [-b.sin, b.cos],
  ];
  return directions.every(
    ([x, y]) =>
      Math.abs(dx * x + dy * y) < reach(a, x, y) + reach(b, x, y) + LABEL_GAP
  );
}

// Places to try for a name around its marker, best first.
function spotsAround(marker, width, radius = MARKER_SIZE / 2) {
  const beside = radius + 5 + width / 2;
  const above = radius + 3 + THEATRE_LINE_HEIGHT / 2;
  const lean = width * 0.35;
  return [
    [0, above],
    [0, -above],
    [beside, 0],
    [-beside, 0],
    [lean, above],
    [-lean, above],
    [lean, -above],
    [-lean, -above],
  ].map(([dx, dy]) =>
    makeBox(marker.x + dx, marker.y + dy, width, THEATRE_LINE_HEIGHT)
  );
}

// Along the line: above it if possible, otherwise below.
function stationSpots(station, k, width) {
  const { angle } = station;
  return [-1, 1].map((side) =>
    makeBox(
      station.lineX * k - Math.sin(angle) * STATION_LABEL_OFFSET * side,
      station.lineY * k + Math.cos(angle) * STATION_LABEL_OFFSET * side,
      width,
      STATION_LINE_HEIGHT,
      angle
    )
  );
}

/**
 * Labels are placed one at a time, most important first: the highlighted
 * station and selected theatre, which are always named, then other theatres
 * (well-spaced ones first, which fits more in), then stations. A label with no
 * free spot is left out until you zoom in. Theatres that a filter has faded
 * keep their place, so nothing jumps, but have no name.
 *
 * `previousSpots` maps id -> the spot used last time. It is tried first, so
 * labels don't hop between sides while zooming. This function updates it.
 */
export function layoutOverlay({
  theatres,
  stations,
  k,
  selectedId,
  highlightedId,
  shownType,
  previousSpots,
}) {
  const markers = theatres.map((t) => ({ id: t.id, x: t.x * k, y: t.y * k }));
  spreadMarkers(markers);
  for (const marker of markers) {
    const room = nearestDistance(marker, markers) / 2;
    marker.tapRadius = Math.min(Math.max(room, MARKER_SIZE / 2), MAX_TAP_RADIUS);
  }

  const taken = [
    ...markers.map((m) => makeBox(m.x, m.y, MARKER_SIZE, MARKER_SIZE)),
    ...stations.map((s) => {
      const isHighlighted = s.id === highlightedId;
      const size = 2 * (isHighlighted ? HIGHLIGHT_RADIUS : STATION_RADIUS);
      return { ...makeBox(s.x * k, s.y * k, size, size), stationId: s.id };
    }),
  ];
  const labels = new Map();

  const place = (id, spots) => {
    const previous = previousSpots.get(id);
    const order = spots.map((_, i) => i);
    if (previous !== undefined) order.unshift(previous);
    // A station's name may sit close to its own circle, just not to others.
    const others = taken.filter((other) => other.stationId !== id);
    const free = order.find(
      (i) => !others.some((other) => overlaps(spots[i], other))
    );
    if (free === undefined) return false;
    previousSpots.set(id, free);
    taken.push(spots[free]);
    labels.set(id, spots[free]);
    return true;
  };

  // For names that must show, wherever they cover least.
  const placeAlways = (id, spots) => {
    if (place(id, spots)) return;
    const clashes = (spot) => taken.filter((o) => overlaps(spot, o)).length;
    const [best] = [...spots].sort((a, b) => clashes(a) - clashes(b));
    labels.set(id, best);
    taken.push(best);
  };

  const highlighted = stations.find((s) => s.id === highlightedId);
  if (highlighted) {
    const marker = { x: highlighted.x * k, y: highlighted.y * k };
    previousSpots.delete(highlightedId); // it had a different set of spots
    placeAlways(
      highlightedId,
      spotsAround(marker, highlighted.labelWidth, HIGHLIGHT_RADIUS)
    );
    previousSpots.delete(highlightedId);
  }

  const byImportance = theatres
    .map((theatre, i) => ({ theatre, marker: markers[i] }))
    .sort(
      (a, b) =>
        (b.theatre.id === selectedId) - (a.theatre.id === selectedId) ||
        b.theatre.isolation - a.theatre.isolation
    );
  for (const { theatre, marker } of byImportance) {
    if (isFilteredOut(theatre, shownType)) continue;
    const spots = spotsAround(marker, theatre.labelWidth);
    if (theatre.id === selectedId) placeAlways(theatre.id, spots);
    else place(theatre.id, spots);
  }

  const named = highlighted ? [highlighted] : [];
  for (const station of stations) {
    const isRepeat = named.some(
      (other) =>
        other.name === station.name &&
        Math.hypot(other.x - station.x, other.y - station.y) * k <
          REPEAT_NAME_DISTANCE
    );
    if (isRepeat || station.id === highlightedId) continue;
    if (place(station.id, stationSpots(station, k, station.labelWidth))) {
      named.push(station);
    }
  }

  return { markers, labels };
}

/** Distance to the nearest neighbour, used above to rank labels. */
export function withIsolation(points) {
  return points.map((point) => ({
    ...point,
    isolation: nearestDistance(point, points),
  }));
}
