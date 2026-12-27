import { fillArea, fillLand, softenEdge } from "../../map/drawing/areas";
import { drawBridges, drawRoads, drawTube } from "../../map/drawing/lines";
import { drawGrain } from "../../map/drawing/texture";
import theme from "./theme";

const { land, water, park, roadMain, roadMinor } = theme.colors;

/** A quiet navy city, and a river that deepens smoothly towards its banks. */
export function draw(tile) {
  fillLand(tile, land);
  fillArea(tile, "parks", park);
  drawRoads(tile, "roadsMinor", { width: 1, colour: roadMinor });
  drawRoads(tile, "roadsMain", { width: 2.4, colour: roadMain });
  fillArea(tile, "water", water);
  softenEdge(tile, "water", { reach: 34, colour: "#11224a", strength: 0.9, steps: 16 });
  drawBridges(tile, {
    width: 3.2,
    colour: "#8f86a0",
    edge: "#0c1838",
    edgeWidth: 1.2,
    lanes: [{ width: 2, colour: "#5f5c84" }],
  });
  drawTube(tile, { edge: "#a5aed6", edgeWidth: 0.7, width: 1.7 });
  drawGrain(tile, { strength: 0.16 });
}
