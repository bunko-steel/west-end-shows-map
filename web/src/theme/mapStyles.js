/**
 * Each theme's way of drawing the map. Only the worker loads these, one at a
 * time. The rest of each theme is listed in themes.js.
 */
const mapStyles = {
  "opening-night": () => import("./opening-night/mapStyle"),
  "ink-and-wash": () => import("./ink-and-wash/mapStyle"),
  "paper-theatre": () => import("./paper-theatre/mapStyle"),
  burgundy: () => import("./burgundy/mapStyle"),
  royal: () => import("./royal/mapStyle"),
  ink: () => import("./ink/mapStyle"),
};

/** @returns {Promise<{ draw: (tile: object) => void }>} */
export const loadMapStyle = (id) => mapStyles[id]();
