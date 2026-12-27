import {
  drawContours,
  fillArea,
  fillLand,
  outlineArea,
} from "../../map/drawing/areas";
import { drawBridges, drawRoads, drawTube } from "../../map/drawing/lines";
import { drawDots } from "../../map/drawing/patterns";
import { drawGrain } from "../../map/drawing/texture";
import theme from "./theme";

const { land, water, park, roadMain, roadMinor } = theme.colors;

const SEAM = "#2b080e"; // a dark line either side of the gold

/** Gold thread on velvet, with a near-black river and beaded parks. */
export function draw(tile) {
  fillLand(tile, land);
  fillArea(tile, "parks", park);
  drawDots(tile, "parks", { gap: 8, radius: 1.05, colour: "#c79a4a" });
  drawRoads(tile, "roadsMinor", { width: 0.8, colour: roadMinor });
  drawRoads(tile, "roadsMain", { width: 3.4, colour: SEAM });
  drawRoads(tile, "roadsMain", { width: 2, colour: roadMain });
  fillArea(tile, "water", water);
  drawContours(tile, "water", {
    gap: 15,
    width: 1,
    colours: ["#c9984a", "#a87a3a", "#8a6231"],
    water,
  });
  outlineArea(tile, "water", { width: 1.8, colour: "#e8c26a" });
  drawBridges(tile, {
    width: 3,
    colour: roadMain,
    edge: SEAM,
    edgeWidth: 1.2,
    lanes: [{ width: 1.2, colour: "#f3d58a" }],
  });
  drawTube(tile, { edge: "#f6e3b8", edgeWidth: 0.8, width: 1.7 });
  drawGrain(tile, { strength: 0.3 });
}
