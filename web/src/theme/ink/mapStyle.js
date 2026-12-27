import { fillArea, fillLand } from "../../map/drawing/areas";
import { drawBridges, drawRoads, drawTube } from "../../map/drawing/lines";
import { drawDots } from "../../map/drawing/patterns";
import { drawStrokes } from "../../map/drawing/scatter";
import { drawGrain } from "../../map/drawing/texture";
import theme from "./theme";

const { land, water, roadMain, roadMinor } = theme.colors;

/** Black ink on white paper: strong streets, dotted parks, carved waves. */
export function draw(tile) {
  fillLand(tile, land);
  drawDots(tile, "parks", { gap: 5.4, radius: 1.3, colour: roadMain });
  drawRoads(tile, "roadsMinor", { width: 1.1, colour: roadMinor });
  drawRoads(tile, "roadsMain", { width: 3.4, colour: roadMain });
  fillArea(tile, "water", water);
  drawStrokes(tile, {
    kind: "ripple",
    gap: 25,
    length: [14, 42],
    height: 1.9,
    width: 1.3,
    inks: [{ colour: land, share: 1 }],
  });
  drawBridges(tile, {
    width: 5,
    colour: land,
    edge: water,
    edgeWidth: 1.5,
    lanes: [{ width: 3.4, colour: roadMain }],
  });
  drawTube(tile, { edge: land, edgeWidth: 1.4, width: 1.8 });
  drawGrain(tile, { strength: 0.4 });
}
