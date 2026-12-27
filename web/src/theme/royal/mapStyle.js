import {
  drawContours,
  fillArea,
  fillLand,
  outlineArea,
} from "../../map/drawing/areas";
import { drawBridges, drawRoads, drawTube } from "../../map/drawing/lines";
import { drawGrid, drawHatching } from "../../map/drawing/patterns";
import { drawGrain } from "../../map/drawing/texture";
import theme from "./theme";

const { land, water, roadMain, roadMinor } = theme.colors;

const PARK_INK = "#a9d6e8";

// One for each line, fading out towards the middle of the river
const DEPTHS = [
  "#6f92d9",
  "#5c80cb",
  "#4b6fbc",
  "#3f62ae",
  "#34569f",
  "#2b4c92",
  "#234286",
];

/** White lines on blue: squared paper, hatched parks, a river with contours. */
export function draw(tile) {
  fillLand(tile, land);
  drawGrid(tile, { gap: 16, width: 0.8, colour: "#ffffff12" });
  drawGrid(tile, { gap: 80, width: 0.8, colour: "#ffffff1f" });
  drawHatching(tile, "parks", { gap: 6, width: 0.8, colour: `${PARK_INK}aa` });
  outlineArea(tile, "parks", { width: 0.8, colour: PARK_INK });
  drawRoads(tile, "roadsMinor", { width: 0.7, colour: roadMinor });
  drawRoads(tile, "roadsMain", { width: 3.6, colour: roadMain });
  drawRoads(tile, "roadsMain", { width: 2.1, colour: land });
  fillArea(tile, "water", water);
  drawContours(tile, "water", { gap: 6.5, width: 0.9, colours: DEPTHS, water });
  outlineArea(tile, "water", { width: 1.4, colour: roadMain });
  drawBridges(tile, {
    width: 4,
    colour: land,
    edge: roadMain,
    edgeWidth: 1,
    lanes: [
      { width: 3.6, colour: roadMain },
      { width: 2.1, colour: land },
    ],
  });
  drawTube(tile, { edge: "#e9f0ff", edgeWidth: 0.8, width: 1.7 });
  drawGrain(tile, { strength: 0.22 });
}
