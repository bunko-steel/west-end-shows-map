/**
 * Fetches roads, water and parks from OpenStreetMap and writes
 * data/mapData.json. Run this before fetchTubeData.js, which reuses its bounds.
 */

import fs from "fs/promises";
import { runFetchScript, runOverpassQuery } from "./lib/overpass.js";
import {
  METRES_PER_DEGREE,
  chainSegments,
  clipLine,
  clipPolygon,
  encodePoints,
  isClosed,
  passesThrough,
  signedAreaSquareMetres,
  simplify,
  toPoints,
} from "./lib/geometry.js";

const THEATRES_PATH = new URL("../data/theatres.json", import.meta.url);
const OUTPUT_PATH = new URL("../data/mapData.json", import.meta.url);

// The website never shows anything outside this area. It is sized so that a
// 5120x1440 window and a 360x800 phone both open at a comfortable zoom.
const MAP_WIDTH_METRES = 6800;
const MAP_HEIGHT_METRES = 6100;
const MIN_THEATRE_PADDING_METRES = 500;

const SIMPLIFY_METRES = 0.5;
// Verges and flower beds smaller than this are invisible on the map.
const MIN_AREA_SQUARE_METRES = 60;

// "trunk" is OpenStreetMap's word for the biggest through roads, such as Euston
// Road and Park Lane.
const MAIN_ROADS = new Set(["trunk", "primary", "secondary"]);

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  return (sorted[Math.floor(middle)] + sorted[Math.ceil(middle) - 1]) / 2;
}

// Centred on the median theatre, so the two at Victoria don't drag it south.
function getMapBounds(theatres) {
  const lats = theatres.map((t) => t.lat);
  const lngs = theatres.map((t) => t.lng);
  const centre = { lat: median(lats), lng: median(lngs) };
  const latDegrees = (metres) => metres / METRES_PER_DEGREE;
  const lngDegrees = (metres) =>
    latDegrees(metres) / Math.cos((centre.lat * Math.PI) / 180);
  const round = (degrees) => Number(degrees.toFixed(6));

  const bounds = {
    minLat: round(centre.lat - latDegrees(MAP_HEIGHT_METRES / 2)),
    maxLat: round(centre.lat + latDegrees(MAP_HEIGHT_METRES / 2)),
    minLng: round(centre.lng - lngDegrees(MAP_WIDTH_METRES / 2)),
    maxLng: round(centre.lng + lngDegrees(MAP_WIDTH_METRES / 2)),
  };

  const padLat = latDegrees(MIN_THEATRE_PADDING_METRES);
  const padLng = lngDegrees(MIN_THEATRE_PADDING_METRES);
  const outside = theatres.filter(
    (t) =>
      t.lat - padLat < bounds.minLat ||
      t.lat + padLat > bounds.maxLat ||
      t.lng - padLng < bounds.minLng ||
      t.lng + padLng > bounds.maxLng
  );
  if (outside.length > 0) {
    throw new Error(
      `Too close to the map edge: ${outside.map((t) => t.name).join(", ")}. ` +
        "Increase MAP_WIDTH_METRES or MAP_HEIGHT_METRES."
    );
  }
  return bounds;
}

const toBbox = (b) => `${b.minLat},${b.minLng},${b.maxLat},${b.maxLng}`;

// Both queries ask for complete shapes ("out geom" with no box). We cut them to
// the bounds ourselves, so roads reach the edge and parks keep their outline.
const waysQuery = (bounds) => `
  [out:json][timeout:900][bbox:${toBbox(bounds)}];
  (
    way["highway"~"^(trunk|primary|secondary|tertiary|unclassified|residential|pedestrian|living_street)$"];
    way["natural"="water"];
    way["waterway"="riverbank"];
    way["leisure"="park"];
    way["landuse"~"^(grass|forest)$"];
  );
  out geom;
`;

// Large areas such as the Thames and Hyde Park are "relations": many ways that
// together make one outline.
const relationsQuery = (bounds) => `
  [out:json][timeout:900][bbox:${toBbox(bounds)}];
  (
    relation["natural"="water"];
    relation["waterway"="riverbank"];
    relation["leisure"="park"];
  );
  out geom;
`;

// Garden squares, palace grounds and playing fields. They are often private, so
// they aren't tagged as parks, but without them the map has odd blank patches.
const gardensQuery = (bounds) => `
  [out:json][timeout:900][bbox:${toBbox(bounds)}];
  (
    way["leisure"~"^(garden|recreation_ground)$"];
    way["landuse"~"^(recreation_ground|cemetery|village_green)$"];
    relation["leisure"~"^(garden|recreation_ground)$"];
    relation["landuse"~"^(recreation_ground|cemetery|village_green|grass|forest)$"];
  );
  out geom;
`;

const isWater = (tags) =>
  tags.natural === "water" || tags.waterway === "riverbank";
// Only a tagged bridge. Roads also pass under the river, in tunnels.
const isBridge = ({ bridge, tunnel }) =>
  Boolean(bridge) && bridge !== "no" && (!tunnel || tunnel === "no");

/** Joins a relation's outer ways into closed rings. Holes are skipped. */
function getRelationRings(relation) {
  const outerWays = relation.members.filter(
    (m) => m.type === "way" && m.role === "outer" && m.geometry
  );
  const chains = chainSegments(outerWays.map((m) => toPoints(m.geometry)));
  const rings = chains.filter(isClosed);
  if (rings.length < chains.length) {
    // Closing an open chain would draw a false straight line across the map.
    console.warn(
      `  Relation ${relation.id} (${relation.tags.name ?? "unnamed"}): ` +
        `skipped ${chains.length - rings.length} outline(s) that don't close`
    );
  }
  return { rings, wayIds: outerWays.map((m) => m.ref) };
}

function buildLayers(ways, relations, bounds) {
  const layers = {
    parks: [],
    water: [],
    roadsMinor: [],
    roadsMain: [],
    // The bridges over water again, because the site draws water over roads
    bridgesMinor: [],
    bridgesMain: [],
  };
  const waterRings = [];

  const add = (layer, points) => {
    const packed = encodePoints(points, bounds);
    if (packed.length >= 4) layers[layer].push(packed);
  };
  const addArea = (layer, ring) => {
    const clipped = clipPolygon(ring, bounds);
    if (clipped.length < 3) return;
    const area = signedAreaSquareMetres(clipped);
    if (Math.abs(area) < MIN_AREA_SQUARE_METRES) return;
    if (layer === "water") waterRings.push(clipped);
    // The website fills all parks as one shape. If outlines ran in different
    // directions, a lawn inside a park would become a hole in it.
    if (area < 0) clipped.reverse();
    // Simplify needs two distinct ends, so split the ring at its middle.
    const middle = Math.floor(clipped.length / 2);
    add(layer, [
      ...simplify(clipped.slice(0, middle + 1), SIMPLIFY_METRES),
      ...simplify([...clipped.slice(middle), clipped[0]], SIMPLIFY_METRES)
        .slice(1, -1),
    ]);
  };

  const drawnWayIds = new Set();
  for (const relation of relations) {
    const { rings, wayIds } = getRelationRings(relation);
    if (rings.length === 0) continue;
    wayIds.forEach((id) => drawnWayIds.add(id));
    const layer = isWater(relation.tags) ? "water" : "parks";
    rings.forEach((ring) => addArea(layer, ring));
  }

  const bridges = [];
  for (const way of ways) {
    const { tags } = way;
    const points = toPoints(way.geometry);

    if (tags.highway) {
      const size = MAIN_ROADS.has(tags.highway) ? "Main" : "Minor";
      const pieces = clipLine(points, bounds).map((piece) =>
        simplify(piece, SIMPLIFY_METRES)
      );
      pieces.forEach((piece) => add(`roads${size}`, piece));
      if (isBridge(tags)) bridges.push([`bridges${size}`, pieces]);
    } else if (!drawnWayIds.has(way.id) && isClosed(points)) {
      addArea(isWater(tags) ? "water" : "parks", points);
    }
  }
  // Now that all the water is known
  for (const [layer, pieces] of bridges) {
    pieces
      .filter((piece) => waterRings.some((ring) => passesThrough(piece, ring)))
      .forEach((piece) => add(layer, piece));
  }
  return layers;
}

async function main() {
  const theatres = JSON.parse(await fs.readFile(THEATRES_PATH, "utf-8"));
  const bounds = getMapBounds(theatres);
  console.log("Fetching map data for bounds:", bounds);

  console.log("Fetching roads, parks and ponds...");
  const ways = await runOverpassQuery("map-ways", waysQuery(bounds));

  console.log("Fetching the river and large parks...");
  const relations = await runOverpassQuery(
    "map-relations",
    relationsQuery(bounds)
  );

  console.log("Fetching gardens and playing fields...");
  const gardens = await runOverpassQuery("map-gardens", gardensQuery(bounds));

  // The queries overlap a little, so keep each shape once.
  const byId = new Map(
    [ways, relations, gardens]
      .flatMap((reply) => reply.elements)
      .map((element) => [`${element.type} ${element.id}`, element])
  );
  const elements = [...byId.values()];
  const layers = buildLayers(
    elements.filter((element) => element.type === "way"),
    elements.filter((element) => element.type === "relation"),
    bounds
  );
  for (const [name, shapes] of Object.entries(layers)) {
    if (shapes.length === 0) {
      throw new Error(`Overpass returned no usable ${name}`);
    }
  }

  await fs.writeFile(OUTPUT_PATH, JSON.stringify({ bounds, layers }));
  const counts = Object.entries(layers).map(([k, v]) => `${v.length} ${k}`);
  console.log(`Saved ${counts.join(", ")}.`);
}

runFetchScript(main, "fetch-map-data");
