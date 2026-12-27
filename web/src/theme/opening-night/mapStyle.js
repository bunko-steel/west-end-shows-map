import { drawBands, fillArea, fillLand } from "../../map/drawing/areas";
import { drawBridges, drawRoads, drawTube } from "../../map/drawing/lines";
import { drawStrokes } from "../../map/drawing/scatter";
import { drawGrain } from "../../map/drawing/texture";
import theme from "./theme";

const { land, water, park, roadMain, roadMinor } = theme.colors;

/** A quiet navy city and a banded blue river with a little gold light on it. */
export function draw(tile) {
  fillLand(tile, land);
  fillArea(tile, "parks", park);
  drawRoads(tile, "roadsMinor", { width: 1, colour: roadMinor });
  drawRoads(tile, "roadsMain", { width: 2.4, colour: roadMain });
  fillArea(tile, "water", water);
  drawBands(tile, "water", [
    { reach: 17, colour: "#17305f" },
    { reach: 7, colour: "#122349" },
  ]);
  drawStrokes(tile, {
    kind: "glint",
    gap: 58,
    length: [5, 19],
    width: 1.3,
    inks: [
      { colour: "#c79a5c", share: 0.6 },
      { colour: "#456aa8", share: 0.4 },
    ],
  });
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
