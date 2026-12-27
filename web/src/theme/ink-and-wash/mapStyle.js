import {
  fillArea,
  fillLand,
  outlineArea,
  softenEdge,
} from "../../map/drawing/areas";
import { drawBridges, drawRoads, drawTube } from "../../map/drawing/lines";
import { drawStrokes, drawTrees } from "../../map/drawing/scatter";
import { drawBlots, drawGrain } from "../../map/drawing/texture";
import theme from "./theme";

const { land, water, park, roadMain, roadMinor } = theme.colors;

// The two sides of a street, with bare paper between them
const streets = [
  { width: 2.3, colour: roadMain },
  { width: 1, colour: land },
];

/** Rose ink streets, washes of paint for the parks and river, little trees. */
export function draw(tile) {
  fillLand(tile, land);

  fillArea(tile, "parks", park);
  drawBlots(tile, "parks", { colour: "#9dbd84", strength: 0.75, size: 260 });
  softenEdge(tile, "parks", { reach: 7, colour: "#7ea46a", strength: 0.55 });

  drawRoads(tile, "roadsMinor", { width: 0.75, colour: roadMinor });
  streets.forEach((line) => drawRoads(tile, "roadsMain", line));

  fillArea(tile, "water", water);
  drawBlots(tile, "water", { colour: "#8fd0d8", strength: 0.6, size: 420 });
  drawBlots(tile, "water", { colour: "#2f78ad", strength: 0.4, size: 300, salt: 5 });
  softenEdge(tile, "water", { reach: 24, colour: "#174f86", strength: 0.93, steps: 14 });
  outlineArea(tile, "water", { width: 1.2, colour: "#173f6b" });
  drawStrokes(tile, {
    kind: "crest",
    gap: 34,
    length: [8, 24],
    height: 2,
    width: 1.2,
    inks: [
      { colour: "#e9f4eecc", share: 0.5 },
      { colour: "#e9f4ee88", share: 0.5 },
    ],
  });
  drawBridges(tile, {
    width: 3.2,
    colour: land,
    edge: roadMain,
    edgeWidth: 0.9,
    lanes: streets,
  });

  drawTrees(tile, {
    gap: 11,
    colours: ["#5f8f52", "#3f7350", "#8fae58", "#5f8f52"],
    rare: ["#d98f7a", "#e3a596"],
    ink: "#27482f",
    shadow: "#27482f26",
  });
  drawTube(tile, { edge: land, edgeWidth: 1.2, width: 1.8 });
  drawGrain(tile, { strength: 0.4 });
}
