/**
 * One square of the map being drawn, handed to every drawing tool.
 *
 * Tiles are cut from one big picture of the whole map at a given scale, always
 * on whole pixels. Tools place everything by its position on the map, never by
 * its position in the tile, so neighbours fit together exactly.
 *
 * Mock-ups were designed at DESIGN_SCALE, and sizes in the theme styles are
 * "design pixels" at that scale. As you zoom in there are three ways to grow:
 *   metres(n)  stays n pixels wide at any zoom: hairlines
 *   grown(n)   grows gently with zoom: roads, river bands
 *   n * unit   grows with the map, then halves at the next level of detail:
 *              dots and hatching, which must keep their places
 *   n * wideUnit  the same, but halves half as often. Trees spread out and
 *              get bigger close up, instead of turning into noise.
 * Strokes on the water use strokeLevel, whose spacing keeps up with their
 * length, which is "grown".
 */

import { boxesMeet } from "./geometry";

export const DESIGN_SCALE = 0.46; // pixels per metre in the mock-ups

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/**
 * Whole steps, each twice as detailed. 0 at the mock-ups' own scale. Patterns
 * are drawn from 0.8 to 1.6 times their design size: too big for a moment is
 * calmer than too small, which looks like noise.
 */
const getLevel = (k) => Math.floor(Math.log2(k / DESIGN_SCALE) + 0.32);

export function createTile({ ctx, geometry, k, ratio, column, row, size, isTubeShown }) {
  const scale = k * ratio; // real pixels per metre
  const box = {
    minX: (column * size) / scale,
    minY: (row * size) / scale,
    maxX: ((column + 1) * size) / scale,
    maxY: ((row + 1) * size) / scale,
  };
  const level = getLevel(k);
  const growth = clamp(Math.sqrt(k / DESIGN_SCALE), 0.72, 2.8);
  const wideLevel = level > 0 ? Math.ceil(level / 2) : level;
  const doublings = Math.log2(k / DESIGN_SCALE);
  const strokeLevel = Math.floor(doublings > 0 ? doublings / 2 : doublings);
  const areas = {};

  const tile = {
    ctx,
    geometry,
    k,
    ratio,
    size,
    column,
    row,
    box,
    isTubeShown,
    isCloseUp: level > 0,
    unit: 1 / (DESIGN_SCALE * 2 ** level),
    wideLevel,
    wideUnit: 1 / (DESIGN_SCALE * 2 ** wideLevel),
    strokeLevel,
    strokeUnit: 1 / (DESIGN_SCALE * 2 ** strokeLevel),
    metres: (pixels) => pixels / k,
    grown: (pixels) => (pixels * growth) / k,

    /** Draws in world metres from now on. */
    useMetres(target = ctx, padding = 0) {
      target.setTransform(
        scale, 0, 0, scale,
        padding - column * size,
        padding - row * size
      );
    },

    /** Draws in the tile's own pixels from now on. */
    usePixels() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    },

    /** The parks or water in this tile: { fill, bank, shapes }. */
    area(name) {
      areas[name] ??= collectArea(geometry.areas[name], box, 160 / scale);
      return areas[name];
    },

    /** The lines of one layer near this tile, as a list of paths. */
    lines(name) {
      return geometry.lines[name]
        .filter((chunk) => boxesMeet(chunk.box, box, 60 / scale))
        .map((chunk) => chunk.path);
    },
  };
  return tile;
}

function collectArea(all, box, margin) {
  const shapes = all.filter((shape) => boxesMeet(shape.box, box, margin));
  const fill = new Path2D();
  const bank = new Path2D();
  for (const shape of shapes) {
    fill.addPath(shape.path);
    bank.addPath(shape.bank);
  }
  return { shapes, fill, bank };
}
