/** Paper grain and uneven paint, from noise made once and then repeated. */

import { hash, makeCanvas } from "./canvas";
import { insideArea } from "./areas";

const GRAIN_SIZE = 256; // must divide the tile size, so that it never shows
const CLOUD_SIZE = 256;

let grainImage = null;
const clouds = new Map(); // colour -> image

function makeImage(size, getPixel) {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    image.data.set(getPixel(i % size, Math.floor(i / size)), i * 4);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

function makeGrain() {
  return makeImage(GRAIN_SIZE, (x, y) => {
    const value = hash(x, y, 71) * 255;
    return [value, value, value, 255];
  });
}

/** Fine grain over the whole tile, lighter and darker by equal amounts. */
export function drawGrain(tile, { strength }) {
  const { ctx, size, ratio } = tile;
  grainImage ??= makeGrain();
  const dot = Math.max(1, Math.round(ratio)); // about one CSS pixel
  tile.usePixels();
  ctx.save();
  ctx.globalCompositeOperation = "soft-light";
  ctx.globalAlpha = strength;
  ctx.imageSmoothingEnabled = false;
  const offset = (index) => (index * size) % (GRAIN_SIZE * dot);
  ctx.translate(-offset(tile.column), -offset(tile.row));
  ctx.scale(dot, dot);
  ctx.fillStyle = ctx.createPattern(grainImage, "repeat");
  ctx.fillRect(0, 0, size + GRAIN_SIZE, size + GRAIN_SIZE);
  ctx.restore();
}

const smooth = (t) => t * t * (3 - 2 * t);

/** Soft noise that repeats exactly, from three sizes of blot. */
function cloudAt(x, y, salt) {
  let total = 0;
  for (const [cells, weight] of [[4, 0.55], [9, 0.3], [21, 0.15]]) {
    const [u, v] = [(x / CLOUD_SIZE) * cells, (y / CLOUD_SIZE) * cells];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [s, t] = [smooth(u - i), smooth(v - j)];
    const at = (a, b) => hash(a % cells, b % cells, salt + cells);
    const top = at(i, j) * (1 - s) + at(i + 1, j) * s;
    const bottom = at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s;
    total += weight * (top * (1 - t) + bottom * t);
  }
  return total;
}

/**
 * Blots of a second colour inside an area, as when watercolour pools.
 * `size` is how far apart they repeat, in design pixels.
 */
export function drawBlots(tile, name, { colour, strength, size, salt = 0 }) {
  const { ctx, unit } = tile;
  const key = `${colour} ${salt}`;
  if (!clouds.has(key)) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
    const image = makeImage(CLOUD_SIZE, (x, y) => {
      const amount = Math.min(Math.max((cloudAt(x, y, salt) - 0.4) / 0.32, 0), 1);
      return [r, g, b, 255 * smooth(amount)];
    });
    clouds.set(key, image);
  }
  insideArea(tile, name, () => {
    ctx.globalAlpha = strength;
    const scale = (size * unit) / CLOUD_SIZE;
    ctx.scale(scale, scale);
    const { box } = tile;
    ctx.fillStyle = ctx.createPattern(clouds.get(key), "repeat");
    ctx.fillRect(
      box.minX / scale - 1,
      box.minY / scale - 1,
      (box.maxX - box.minX) / scale + 2,
      (box.maxY - box.minY) / scale + 2
    );
  });
}

/** Forgets one theme's blots when another takes over. */
export const clearTextures = () => clouds.clear();
