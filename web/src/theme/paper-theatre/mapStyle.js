import {
  drawBands,
  fillArea,
  fillLand,
  outlineArea,
  shadeInside,
} from "../../map/drawing/areas";
import { drawBridges, drawRoads, drawTube } from "../../map/drawing/lines";
import { drawGrain } from "../../map/drawing/texture";
import theme from "./theme";

const { land, water, park, roadMain, roadMinor } = theme.colors;

const step = { colour: "#0a242c99", blur: 7, x: 2, y: 4 };

/** Sheets of paper: a river cut down in steps, sunken parks, paler streets. */
export function draw(tile) {
  fillLand(tile, land);
  drawRoads(tile, "roadsMinor", { width: 2.2, colour: roadMinor });

  fillArea(tile, "parks", park);
  shadeInside(tile, "parks", { colour: "#1d2f2299", blur: 5, x: 1.5, y: 2.5 });

  drawRoads(tile, "roadsMain", { width: 6.3, colour: "#c9ae80" });
  drawRoads(tile, "roadsMain", { width: 4.6, colour: roadMain });

  fillArea(tile, "water", water);
  drawBands(tile, "water", [
    { reach: 31, colour: "#235563", shadow: step },
    { reach: 19, colour: "#3b7480", shadow: step },
    { reach: 8, colour: "#76a5a2", shadow: step },
  ]);
  shadeInside(tile, "water", { colour: "#0c2a33cc", blur: 9, x: 3, y: 6 });
  outlineArea(tile, "water", { width: 1.6, colour: "#fff8e8" });

  drawBridges(tile, {
    width: 5.8,
    colour: land,
    edge: "#c9ae80",
    edgeWidth: 1.2,
    lanes: [{ width: 4.6, colour: roadMain }],
    shadow: { colour: "#0a242c99", blur: 6, x: 2, y: 4 },
  });
  drawTube(tile, { edge: "#fbf5e8", edgeWidth: 1, width: 1.8 });
  drawGrain(tile, { strength: 0.38 });
}
