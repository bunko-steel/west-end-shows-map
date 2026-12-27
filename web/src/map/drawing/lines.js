/** Tools for streets, bridges and tube lines. */

import { setShadow } from "./areas";
import { DESIGN_SCALE } from "./tile";

/** @param {"roadsMinor"|"roadsMain"} name - which streets */
export function drawRoads(tile, name, { width, colour }) {
  const { ctx } = tile;
  tile.useMetres();
  ctx.lineWidth = tile.grown(width);
  ctx.strokeStyle = colour;
  tile.lines(name).forEach((path) => ctx.stroke(path));
}

const DECK_METRES = 8.5; // one side of a main road, so close up nothing shows between

/**
 * Road bridges, which go on after the water. Each is a deck with a line or
 * shadow along both sides, and lanes to join up with the streets close up.
 * Sizes are for main roads: side streets are about half.
 * @param {{width: number, colour: string}[]} lanes - as given to drawRoads()
 * @param {object} [shadow] - what the deck casts on the water below
 */
export function drawBridges(tile, options) {
  const { width, colour, edge, edgeWidth, lanes, shadow } = options;
  const { ctx } = tile;
  tile.useMetres();
  ctx.save();
  ctx.lineCap = "butt";
  const strokeAll = (getWidth, ink) => {
    ctx.strokeStyle = ink;
    for (const [name, share] of [["bridgesMinor", 0.55], ["bridgesMain", 1]]) {
      ctx.lineWidth = getWidth(share);
      tile.lines(name).forEach((path) => ctx.stroke(path));
    }
  };
  const deck = (share) => Math.max(tile.grown(width), DECK_METRES) * share;
  // All the sides first, so the two halves of a wide bridge join up.
  if (shadow) setShadow(tile, shadow);
  strokeAll((share) => deck(share) + 2 * tile.grown(edgeWidth), edge);
  ctx.shadowColor = "transparent";
  strokeAll(deck, colour);
  if (tile.isCloseUp) {
    lanes.forEach((lane) =>
      strokeAll((share) => tile.grown(lane.width) * share, lane.colour)
    );
  }
  ctx.restore();
}

/**
 * The tube, in Transport for London's own colours. The edge is the theme's, and
 * keeps each line apart from streets or land of a similar colour.
 */
export function drawTube(tile, { edge, edgeWidth = 1, width = 2 }) {
  if (!tile.isTubeShown) return;
  const { ctx, k } = tile;
  tile.useMetres();
  const base = Math.min(Math.max(width * Math.sqrt(k / DESIGN_SCALE), 1.4), 4);
  // Every edge goes down before any line, so crossings stay clean.
  ctx.strokeStyle = edge;
  for (const line of tile.geometry.tubeLines) {
    ctx.lineWidth = tile.metres(base * line.width + 2 * edgeWidth);
    ctx.stroke(line.path);
  }
  for (const line of tile.geometry.tubeLines) {
    ctx.strokeStyle = line.colour;
    ctx.lineWidth = tile.metres(base * line.width);
    ctx.stroke(line.path);
  }
}
