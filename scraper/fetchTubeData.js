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
  simplify,
  splitOnNulls,
} from "./lib/geometry.js";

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

/** "Northern line: Morden → Bank → Edgware" and its reverse share one key. */
function getRouteKey(route) {
  const [line, stops = ""] = route.tags.name.split(": ");
  const forwards = stops.split(" → ");
  const backwards = [...forwards].reverse();
  return `${line}: ${[forwards.join(), backwards.join()].sort()[0]}`;
}

/**
 * OpenStreetMap has every route twice, once per direction, and the two usually
 * run on parallel tracks a few metres apart. Drawing both doubles each line,
 * so this keeps one whole direction of each route. Whole matters: mixing
 * pieces of both leaves gaps where the line hops from one track to the other.
 *
 * Of the two, it keeps the one sharing most track with what is drawn already,
 * so branches and lines that run together meet exactly. Different lines on the
 * same track (such as Circle and District) are each kept in full.
 */
function extractLines(elements) {
  const directionsByRoute = Map.groupBy(
    elements.filter((el) => el.type === "relation" && el.tags?.name),
    getRouteKey
  );
  const drawnWayIds = new Set();
  const lines = new Map();

  for (const directions of directionsByRoute.values()) {
    const [track] = directions
      .map(getTrack)
      .map((ways) => ({
        ways,
        shared: ways.filter((w) => drawnWayIds.has(w.ref)).length / ways.length,
      }))
      .sort((a, b) => b.shared - a.shared);

    const { name: routeName, colour = FALLBACK_LINE_COLOUR } =
      directions[0].tags;
    const name = routeName.split(":")[0];
    if (!lines.has(name)) {
      lines.set(name, { id: name, name, colour, ways: new Map() });
    }
    for (const way of track.ways) {
      drawnWayIds.add(way.ref);
      lines.get(name).ways.set(way.ref, way); // branches share trunk ways
    }
  }

  return [...lines.values()].map(({ ways, ...line }) => ({
    ...line,
    segments: [...ways.values()].flatMap((way) => splitOnNulls(way.geometry)),
  }));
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

    stations.push({ id: el.id, name, lat: el.lat, lng: el.lon });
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
  const lines = extractLines(linesData.elements)
    .map((line) => ({
      ...line,
      segments: line.segments
        .flatMap((segment) => clipLine(segment, bounds))
        .map((segment) => simplify(segment, SIMPLIFY_METRES))
        .map((segment) => encodePoints(segment, bounds)),
    }))
    .filter((line) => line.segments.length > 0);
  if (lines.length === 0) throw new Error("Overpass returned no tube lines");

  // Brief pause before the second call - considerate of the shared mirror,
  // and slightly more likely to succeed if it was just momentarily busy.
  await new Promise((r) => setTimeout(r, 5000));

  console.log("Fetching tube stations...");
  const stationsData = await runOverpassQuery(
    "tube-stations",
    buildStationsQuery(bounds)
  );
  const stations = extractStations(stationsData.elements);

  const totalSegments = lines.reduce((sum, l) => sum + l.segments.length, 0);

  if (stations.length === 0) throw new Error("Overpass returned no stations");

  const output = { lines, stations };
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(output));
  console.log(
    `Saved ${lines.length} tube lines (${totalSegments} line segments) and ${stations.length} tube stations.`
  );
}

runFetchScript(main, "fetch-tube-data");
