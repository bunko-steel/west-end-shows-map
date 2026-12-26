/**
 * The map's "world": a flat sheet measured in metres, with (0, 0) at its
 * north-west corner. A camera scale of 2 therefore means 2 pixels per metre.
 */

// A production build keeps only `bounds` from this import, so the camera and
// theatres work before (or without) the large map file, which mapData.js loads.
import { bounds } from "../../../data/mapData.json";

const METRES_PER_DEGREE = (6371000 * Math.PI) / 180;

// Degrees of longitude are narrower than degrees of latitude in London.
const middleLat = (bounds.minLat + bounds.maxLat) / 2;
const METRES_PER_LNG_DEGREE =
  METRES_PER_DEGREE * Math.cos((middleLat * Math.PI) / 180);

export function project(lat, lng) {
  return {
    x: (lng - bounds.minLng) * METRES_PER_LNG_DEGREE,
    y: (bounds.maxLat - lat) * METRES_PER_DEGREE,
  };
}

const southEast = project(bounds.minLat, bounds.maxLng);
export const world = { width: southEast.x, height: southEast.y };

// Must match COORDINATE_SCALE in scraper/lib/geometry.js.
const COORDINATE_SCALE = 1e6;

/**
 * Unpacks one shape from the map files: [lat, lng, dLat, dLng, ...] counted in
 * millionths of a degree from the south-west corner. Returns world points as
 * one flat array, [x, y, x, y, ...].
 */
export function unpackShape(packed) {
  const points = new Array(packed.length);
  let lat = 0;
  let lng = 0;
  for (let i = 0; i < packed.length; i += 2) {
    lat += packed[i];
    lng += packed[i + 1];
    points[i] = (lng / COORDINATE_SCALE) * METRES_PER_LNG_DEGREE;
    points[i + 1] =
      world.height - (lat / COORDINATE_SCALE) * METRES_PER_DEGREE;
  }
  return points;
}
