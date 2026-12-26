/**
 * Fetches London Underground line geometry and station locations from
 * OpenStreetMap. Scoped to the exact same bounding box already used for
 * roads/water/parks in mapData.json - tube data should only cover the
 * area we already render, not the whole network.
 */

import fs from "fs/promises";
import { runFetchScript, runOverpassQuery } from "./lib/overpass.js";
import {
  clipLine,
  distanceMetres,
  encodePoints,
  fromMetres,
  simplify,
  splitOnNulls,
  toMetres,
} from "./lib/geometry.js";
import { snapStations } from "./lib/stationSnap.js";

const MAP_DATA_PATH = new URL("../data/mapData.json", import.meta.url);
const OUTPUT_PATH = new URL("../data/tubeData.json", import.meta.url);

// Used only if OSM is missing a colour tag on a line relation, so a render
// never breaks - shouldn't come up in practice, LU route relations are
// consistently tagged with their official TfL colour.
const FALLBACK_LINE_COLOUR = "#4a4a4a";

// Track is fetched slightly past the map edge, then cut exactly at it, so
// lines run right to the edge instead of stopping at the last point inside.
const EDGE_MARGIN_DEGREES = 0.01;
const SIMPLIFY_METRES = 0.5;

function buildLinesQuery(bounds) {
  const bboxArgs = [
    bounds.minLat - EDGE_MARGIN_DEGREES,
    bounds.minLng - EDGE_MARGIN_DEGREES,
    bounds.maxLat + EDGE_MARGIN_DEGREES,
    bounds.maxLng + EDGE_MARGIN_DEGREES,
  ]
    .map((degrees) => degrees.toFixed(6))
    .join(",");
  return `
    [out:json][timeout:600];
    relation["type"="route"]["route"="subway"]["network"~"London Underground"]
      (${bboxArgs});
    out geom(${bboxArgs});
  `;
}

function buildStationsQuery(bounds) {
  const bboxArgs = `${bounds.minLat},${bounds.minLng},${bounds.maxLat},${bounds.maxLng}`;
  return `
    [out:json][timeout:600];
    node["railway"="station"]["network"~"London Underground"]
      (${bboxArgs});
    out;
  `;
}

// Members with a "platform" role are platform outlines, not track.
const getTrack = (route) =>
  route.members.filter(
    (m) => m.type === "way" && m.geometry && !m.role.startsWith("platform")
  );

// Where trains stop: points on the track itself, unlike the station's point.
const getStops = (route) =>
  route.members
    .filter((m) => m.type === "node" && m.role.startsWith("stop") && m.lat)
    .map((m) => [m.lat, m.lon]);

const getSegments = (ways) =>
  ways.flatMap((way) => splitOnNulls(way.geometry));

/** "Northern line: Morden → Bank → Edgware" and its reverse share one key. */
function getRouteKey(route) {
  const [line, stops = ""] = route.tags.name.split(": ");
  const forwards = stops.split(" → ");
  const backwards = [...forwards].reverse();
  return `${line}: ${[forwards.join(), backwards.join()].sort()[0]}`;
}

/**
 * Picks one direction for every route, starting from `first`. It always adds
 * the direction sharing most track with those picked already. `ids` holds the
 * track inside the map: a line's faraway parts shouldn't sway the choice.
 */
function pickDirections(options, first) {
  const picked = [first];
  const pickedIds = new Set(first.ids);
  const waiting = options.filter((directions) => !directions.includes(first));

  while (waiting.length > 0) {
    let best = { shared: -1 };
    waiting.forEach((directions, index) => {
      for (const direction of directions) {
        const { ids } = direction;
        const shared =
          ids.filter((id) => pickedIds.has(id)).length / (ids.length || 1);
        if (shared > best.shared) best = { shared, direction, index };
      }
    });
    waiting.splice(best.index, 1);
    picked.push(best.direction);
    best.direction.ids.forEach((id) => pickedIds.add(id));
  }
  return { picked, trackCount: pickedIds.size };
}

/**
 * OpenStreetMap has every route twice, once per direction, and the two usually
 * run on parallel tracks a few metres apart. Drawing both doubles each line,
 * so this keeps one whole direction of each route. Whole matters: mixing
 * pieces of both leaves gaps where the line hops from one track to the other.
 *
 * Which direction matters too. Lines that run together (such as the Circle and
 * District) should be on the same track, so it keeps the combination that uses
 * the least track overall. Each line on a shared track is still kept in full.
 */
function extractLines(elements, bounds) {
  const isInside = (p) =>
    p &&
    p.lat > bounds.minLat &&
    p.lat < bounds.maxLat &&
    p.lon > bounds.minLng &&
    p.lon < bounds.maxLng;
  const lines = new Map();
  const directionsByRoute = Map.groupBy(
    elements.filter((el) => el.type === "relation" && el.tags?.name),
    getRouteKey
  );
  const options = [...directionsByRoute.values()].map((directions) =>
    directions.map((route) => {
      const name = route.tags.name.split(":")[0];
      const colour = route.tags.colour ?? FALLBACK_LINE_COLOUR;
      if (!lines.has(name)) {
        lines.set(name, { id: name, name, colour, ways: new Map() });
      }
      const ways = getTrack(route);
      const ids = ways
        .filter((way) => way.geometry.some(isInside))
        .map((way) => way.ref);
      return { line: name, ways, ids, stops: getStops(route) };
    })
  );

  const { picked } = options
    .flat()
    .map((first) => pickDirections(options, first))
    .reduce((best, next) => (next.trackCount < best.trackCount ? next : best));

  for (const { line, ways } of picked) {
    // Branches share trunk ways, so keep each way once.
    for (const way of ways) lines.get(line).ways.set(way.ref, way);
  }
  return {
    routes: picked.map(({ line, ways, stops }) => ({
      line,
      track: getSegments(ways),
      stops,
    })),
    lines: [...lines.values()].map(({ ways, ...line }) => ({
      ...line,
      segments: getSegments([...ways.values()]),
    })),
  };
}

// Below this distance, two same-named nodes are treated as one physical
// point that OSM happens to represent twice, not two real locations.
const COINCIDENT_NODE_METRES = 5;

/**
 * Station nodes come back as plain point elements (no geometry array
 * needed - a node's own lat/lon *is* its geometry).
 *
 * Previously this deduped by name, on the assumption a named station is a
 * single point. But stations that don't share a physical platform -
 * Charing Cross's Northern line platform and its separately-mapped
 * Bakerloo line platform, say - are genuinely separate OSM nodes with the
 * same name, each sitting on its own line. Collapsing them to one node
 * silently dropped a real location. Every node is kept now, so the
 * renderer can attach each one to whichever line it's actually next to -
 * labelling the name again wherever it recurs, which is exactly what the
 * real station layout looks like. Only nodes that are both same-named
 * *and* essentially co-located are merged, since that's a mapping
 * artefact rather than a second real location.
 */
function extractStations(elements) {
  const stations = [];

  for (const el of elements) {
    if (el.type !== "node") continue;
    const name = el.tags && el.tags.name;
    if (!name) continue;

    const isCoincidentDuplicate = stations.some(
      (s) =>
        s.name === name &&
        distanceMetres(s.lat, s.lng, el.lat, el.lon) < COINCIDENT_NODE_METRES
    );
    if (isCoincidentDuplicate) continue;

    const lineNames = (el.tags.line ?? "")
      .split(";")
      .map((line) => `${line} line`);
    stations.push({ id: el.id, name, lat: el.lat, lng: el.lon, lineNames });
  }

  return stations;
}

/**
 * Reads the bounds already used for mapData.json (so tube coverage always
 * matches the rendered map, not the whole Underground network), fetches
 * lines and stations as two separate Overpass calls, and writes the
 * result to tubeData.json.
 */
async function main() {
  const mapDataRaw = await fs.readFile(MAP_DATA_PATH, "utf-8");
  const { bounds } = JSON.parse(mapDataRaw);

  console.log("Fetching tube data for bounds:", bounds);

  console.log("Fetching tube lines...");
  const linesData = await runOverpassQuery("tube-lines", buildLinesQuery(bounds));

  // Brief pause before the second call - considerate of the shared mirror,
  // and slightly more likely to succeed if it was just momentarily busy.
  await new Promise((r) => setTimeout(r, 5000));

  console.log("Fetching tube stations...");
  const stationsData = await runOverpassQuery(
    "tube-stations",
    buildStationsQuery(bounds)
  );
  const allStations = extractStations(stationsData.elements);
  if (allStations.length === 0) throw new Error("Overpass returned no stations");

  const network = extractLines(linesData.elements, bounds);
  const toFlat = (point) => toMetres(point, bounds);
  const { markers, bendLine } = snapStations(
    allStations.map(({ name, lat, lng, lineNames }) => ({
      name,
      lineNames,
      point: toFlat([lat, lng]),
    })),
    network.routes.map(({ line, track, stops }) => ({
      line,
      track: track.map((segment) => segment.map(toFlat)),
      stops: stops.map(toFlat),
    }))
  );
  const stations = allStations.map((station, i) => {
    const [lat, lng] = fromMetres(markers[i], bounds);
    return {
      id: station.id,
      name: station.name,
      lat: Number(lat.toFixed(7)),
      lng: Number(lng.toFixed(7)),
    };
  });
  const lines = network.lines
    .map((line) => ({
      ...line,
      segments: line.segments
        .flatMap((segment) => bendLine(line.name, segment.map(toFlat)))
        .map((segment) => segment.map((point) => fromMetres(point, bounds)))
        .flatMap((segment) => clipLine(segment, bounds))
        .map((segment) => simplify(segment, SIMPLIFY_METRES))
        .map((segment) => encodePoints(segment, bounds)),
    }))
    .filter((line) => line.segments.length > 0);
  if (lines.length === 0) throw new Error("Overpass returned no tube lines");

  const totalSegments = lines.reduce((sum, l) => sum + l.segments.length, 0);

  const output = { lines, stations };
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(output));
  console.log(
    `Saved ${lines.length} tube lines (${totalSegments} line segments) and ${stations.length} tube stations.`
  );
}

runFetchScript(main, "fetch-tube-data");
