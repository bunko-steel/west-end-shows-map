/**
 * Decides where theatres and names go at a given zoom.
 *
 * Positions are world points multiplied by the scale, without the pan. The
 * layout therefore changes only when zooming, and names stay put while you
 * drag. Sizes are in screen pixels, so text stays readable at every zoom.
 */

import { ICON_HALF_HEIGHT, ICON_HALF_WIDTH } from "./TheatreIcon";

const ICON_GAP = 3; // px between neighbouring theatres
const MOVED_ENOUGH = 4; // px from its true place before a line points to it
const STATION_RADIUS = 4;
const MAX_TAP_RADIUS = 22; // a 44px target, the usual comfortable minimum
export const THEATRE_LINE_HEIGHT = 18;
const STATION_LINE_HEIGHT = 14;
const RING_RADIUS = 18; // around the chosen theatre, before iconScale
const HIGHLIGHT_RADIUS = 16; // the ring around a station found by searching
const LABEL_GAP = 2;
// One station can have several entrances on the map. Name it once per area.
const REPEAT_NAME_DISTANCE = 160;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/** Theatres grow a little as you zoom in, and shrink to fit when far out. */
export const getIconScale = (k) =>
  clamp((k / 0.46) ** (k < 0.46 ? 0.55 : 0.32), 0.66, 1.5);

/** Whether a filter by production type fades this theatre back. */
export const isFilteredOut = (theatre, shownType) =>
  shownType !== null && theatre.type !== shownType;

/** Nudges theatres that would overlap just far enough apart. */
function spreadMarkers(points, iconScale) {
  // Icons are wider than tall, so measure in icon widths and heights.
  const width = 2 * ICON_HALF_WIDTH * iconScale + ICON_GAP;
  const height = 2 * ICON_HALF_HEIGHT * iconScale + ICON_GAP;
  for (let pass = 0; pass < 60; pass++) {
    let moved = false;
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const a = points[i];
        const b = points[j];
        const dx = (b.x - a.x) / width;
        const dy = (b.y - a.y) / height;
        const distance = Math.hypot(dx, dy) || 0.01;
        if (distance >= 0.995) continue;
        const push = (1 - distance) / 2 / distance;
        a.x -= dx * push * width;
        a.y -= dy * push * height;
        b.x += dx * push * width;
        b.y += dy * push * height;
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

const makeBox = (x, y, width, height) => ({
  x,
  y,
  halfWidth: width / 2,
  halfHeight: height / 2,
});

const overlaps = (a, b) =>
  Math.abs(a.x - b.x) < a.halfWidth + b.halfWidth + LABEL_GAP &&
  Math.abs(a.y - b.y) < a.halfHeight + b.halfHeight + LABEL_GAP;

/** Places to try for a name around something on the map, best first. */
function spotsAround({ x, y }, width, lineHeight, halfWidth, halfHeight) {
  const beside = halfWidth + 6 + width / 2;
  const above = halfHeight + LABEL_GAP + lineHeight / 2;
  const lean = width * 0.35;
  const corner = halfHeight * 0.75;
  return [
    [beside, 0],
    [-beside, 0],
    [0, above],
    [0, -above],
    [beside, corner],
    [beside, -corner],
    [-beside, corner],
    [-beside, -corner],
    [lean, above],
    [-lean, above],
    [lean, -above],
    [-lean, -above],
    [halfWidth - width / 2, above],
    [width / 2 - halfWidth, above],
    [halfWidth - width / 2, -above],
    [width / 2 - halfWidth, -above],
  ].map(([dx, dy]) => makeBox(x + dx, y + dy, width, lineHeight));
}

/**
 * Names are placed one at a time, most important first: the highlighted
 * station and selected theatre, which are always named, then other theatres
 * (well-spaced ones first, which fits more in), then stations. A name with no
 * free spot is left out until you zoom in. Theatres that a filter has faded
 * keep their place, so nothing jumps, but have no name.
 *
 * `previousSpots` maps id -> the spot used last time. It is tried first, so
 * names don't hop between sides while zooming. This function updates it.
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
  const iconScale = getIconScale(k);
  const halfWidth = ICON_HALF_WIDTH * iconScale;
  const halfHeight = ICON_HALF_HEIGHT * iconScale;
  const markers = theatres.map((t) => ({ id: t.id, x: t.x * k, y: t.y * k }));
  spreadMarkers(markers, iconScale);
  markers.forEach((marker, i) => {
    const room = nearestDistance(marker, markers) / 2;
    marker.tapRadius = clamp(room, halfHeight, MAX_TAP_RADIUS);
    const { x, y } = theatres[i];
    const isMoved = Math.hypot(marker.x - x * k, marker.y - y * k) > MOVED_ENOUGH;
    marker.trueSpot = isMoved ? { x: x * k, y: y * k } : null;
  });

  const taken = [
    ...markers.map(({ id, x, y }) =>
      id === selectedId
        ? makeBox(x, y, 2 * RING_RADIUS * iconScale, 2 * RING_RADIUS * iconScale)
        : makeBox(x, y, 2 * halfWidth, 2 * halfHeight)
    ),
    ...stations.map((s) => {
      const isHighlighted = s.id === highlightedId;
      const size = 2 * (isHighlighted ? HIGHLIGHT_RADIUS : STATION_RADIUS);
      return { ...makeBox(s.x * k, s.y * k, size, size), stationId: s.id };
    }),
  ];
  const labels = new Map();

  const spotsById = new Map(); // names that others may ask to move aside

  /** Spots to try, by index: the one it had last time, then best first. */
  const getOrder = (id, spots) => {
    const order = spots.map((_, i) => i);
    const previous = previousSpots.get(id);
    return previous === undefined ? order : [previous, ...order];
  };

  const put = (id, spots, i) => {
    previousSpots.set(id, i);
    taken.push({ ...spots[i], labelId: id });
    labels.set(id, spots[i]);
    spotsById.set(id, spots);
  };

  /**
   * What each spot would cover, as a function. Only what is near all the spots
   * is looked at, because this runs for every name on every frame of a zoom.
   */
  const lookAround = (id, spots) => {
    const [right, left, below] = spots; // the first three reach furthest
    const reach = {
      x: (left.x + right.x) / 2,
      y: right.y,
      halfWidth: (right.x - left.x) / 2 + right.halfWidth,
      halfHeight: below.y - right.y + below.halfHeight,
    };
    // A station's name may sit close to its own circle, just not to others.
    const near = taken.filter(
      (other) => other.stationId !== id && overlaps(reach, other)
    );
    return (spot) => near.filter((other) => overlaps(spot, other));
  };

  const findFree = (id, spots) => {
    const getBlockers = lookAround(id, spots);
    return getOrder(id, spots).find((i) => getBlockers(spots[i]).length === 0);
  };

  const place = (id, spots) => {
    const free = findFree(id, spots);
    if (free === undefined) return false;
    put(id, spots, free);
    return true;
  };

  /** Makes room by moving one other name to a different side of its theatre. */
  const placeBySwapping = (id, spots) => {
    if (place(id, spots)) return; // an earlier swap may have made room
    const getBlockers = lookAround(id, spots);
    for (const i of getOrder(id, spots)) {
      const inTheWay = getBlockers(spots[i]);
      const other = inTheWay[0].labelId;
      if (inTheWay.length > 1 || !spotsById.has(other)) continue;
      const wanted = { ...spots[i], labelId: id };
      taken[taken.indexOf(inTheWay[0])] = wanted;
      const free = findFree(other, spotsById.get(other));
      taken.splice(taken.indexOf(wanted), 1);
      if (free === undefined) {
        taken.push(inTheWay[0]);
        continue;
      }
      put(id, spots, i);
      put(other, spotsById.get(other), free);
      return;
    }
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
  const stationSpots = (station, radius) =>
    spotsAround(
      { x: station.x * k, y: station.y * k },
      station.labelWidth,
      STATION_LINE_HEIGHT,
      radius,
      radius
    );
  if (highlighted) {
    placeAlways(highlightedId, stationSpots(highlighted, HIGHLIGHT_RADIUS));
  }

  const byImportance = theatres
    .map((theatre, i) => ({ theatre, marker: markers[i] }))
    .sort(
      (a, b) =>
        (b.theatre.id === selectedId) - (a.theatre.id === selectedId) ||
        b.theatre.isolation - a.theatre.isolation
    );
  const leftOver = [];
  for (const { theatre, marker } of byImportance) {
    if (isFilteredOut(theatre, shownType)) continue;
    const isSelected = theatre.id === selectedId;
    const spots = spotsAround(
      marker,
      theatre.labelWidth,
      theatre.nameLines.length * THEATRE_LINE_HEIGHT,
      isSelected ? RING_RADIUS * iconScale : halfWidth,
      isSelected ? RING_RADIUS * iconScale : halfHeight
    );
    if (isSelected) placeAlways(theatre.id, spots);
    else if (!place(theatre.id, spots)) leftOver.push([theatre.id, spots]);
  }
  for (const [id, spots] of leftOver) placeBySwapping(id, spots);

  const named = highlighted ? [highlighted] : [];
  for (const station of stations) {
    const isRepeat = named.some(
      (other) =>
        other.name === station.name &&
        Math.hypot(other.x - station.x, other.y - station.y) * k <
          REPEAT_NAME_DISTANCE
    );
    if (isRepeat || station.id === highlightedId) continue;
    if (place(station.id, stationSpots(station, STATION_RADIUS))) {
      named.push(station);
    }
  }

  return { markers, labels, iconScale };
}

/** Distance to the nearest neighbour, used above to rank names. */
export function withIsolation(points) {
  return points.map((point) => ({
    ...point,
    isolation: nearestDistance(point, points),
  }));
}
