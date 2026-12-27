/**
 * Hand-placed-looking details: trees, waves and glints of light.
 *
 * Every detail is worked out from its place on the map and a fixed seed, so it
 * is the same in every tile, on every visit. Each square of a grid holds one.
 * The next level of detail divides each square into four and keeps the old one,
 * so zooming in only ever adds more.
 */

import { world } from "../projection";
import { hash, makeCanvas } from "./canvas";

const FINEST_LEVEL = 5;
const COARSEST_LEVEL = -3;

/** Which quarter of a square holds the detail it is known by. */
const pickQuarter = (x, y, level, salt) =>
  Math.floor(hash(x, y, salt * 31 + level + 7) * 4);

function findPoint(column, row, level, cell, salt) {
  let [x, y] = [column, row];
  for (let l = level; l < FINEST_LEVEL; l++) {
    const quarter = pickQuarter(x, y, l, salt);
    x = 2 * x + (quarter & 1);
    y = 2 * y + (quarter >> 1);
  }
  const finest = cell / 2 ** (FINEST_LEVEL - level);
  // The level it first appears at. Earlier ones win where two are too close.
  let first = level;
  let [upX, upY] = [column, row];
  while (first > COARSEST_LEVEL) {
    const quarter = (upX & 1) + 2 * (upY & 1);
    upX >>= 1;
    upY >>= 1;
    if (pickQuarter(upX, upY, first - 1, salt) !== quarter) break;
    first--;
  }
  return {
    x: (x + 0.1 + 0.8 * hash(x, y, salt)) * finest,
    y: (y + 0.1 + 0.8 * hash(x, y, salt + 1)) * finest,
    first,
    random: (n) => hash(x, y, salt + 2 + n),
  };
}

/**
 * The details in and just around a tile, from the top of the map down.
 * `gap` is the grid and `apart` the least distance between two, in design px,
 * and `margin` is how far each can reach, in metres. `level` and `unit` say how
 * detailed to be (see tile.js).
 */
function scatter(tile, { level, unit, gap, apart, margin, salt, isAllowed }) {
  const { box } = tile;
  const cell = gap * unit;
  const known = new Map();
  const getPoint = (column, row) => {
    const key = column * 65536 + row;
    if (!known.has(key)) {
      known.set(key, findPoint(column, row, level, cell, salt));
    }
    return known.get(key);
  };
  const isCrowded = (point, column, row) => {
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        if (i === 0 && j === 0) continue;
        if (column + i < 0 || row + j < 0) continue;
        const other = getPoint(column + i, row + j);
        const isEarlier =
          other.first < point.first ||
          (other.first === point.first && other.random(9) < point.random(9));
        const distance = Math.hypot(other.x - point.x, other.y - point.y);
        if (isEarlier && distance < apart * unit) return true;
      }
    }
    return false;
  };

  const points = [];
  const lastColumn = Math.floor((box.maxX + margin) / cell);
  const lastRow = Math.floor((box.maxY + margin) / cell);
  for (let row = Math.max(0, Math.floor((box.minY - margin) / cell)); row <= lastRow; row++) {
    for (
      let column = Math.max(0, Math.floor((box.minX - margin) / cell));
      column <= lastColumn;
      column++
    ) {
      const point = getPoint(column, row);
      if (isAllowed(point) && !isCrowded(point, column, row)) points.push(point);
    }
  }
  return points.sort((a, b) => a.y - b.y || a.x - b.x);
}

const DEPTH_CELL = 3.5; // metres
const MAX_DEPTH = 250;
const depthMaps = new WeakMap(); // geometry -> { parks, water }

/** Draws an area small, then measures how far each spot is from its edge. */
function makeDepthMap(geometry, name) {
  const width = Math.ceil(world.width / DEPTH_CELL);
  const height = Math.ceil(world.height / DEPTH_CELL);
  const ctx = makeCanvas(width, height).getContext("2d", {
    willReadFrequently: true,
  });
  ctx.setTransform(1 / DEPTH_CELL, 0, 0, 1 / DEPTH_CELL, 0, 0);
  geometry.areas[name].forEach(({ path }) => ctx.fill(path));
  if (name === "parks") {
    // Nothing grows in a pond or on a road.
    ctx.globalCompositeOperation = "destination-out";
    geometry.areas.water.forEach(({ path }) => ctx.fill(path));
    ctx.lineWidth = 7;
    for (const roads of ["roadsMinor", "roadsMain"]) {
      geometry.lines[roads].forEach(({ path }) => ctx.stroke(path));
    }
  }
  const { data } = ctx.getImageData(0, 0, width, height);
  const depth = new Uint8Array(width * height);
  for (let i = 0; i < depth.length; i++) {
    depth[i] = data[i * 4 + 3] > 127 ? MAX_DEPTH : 0;
  }
  // Two sweeps, each spot asking its neighbours. A step sideways counts 3 and
  // a diagonal one 4, which is close to the true distance.
  const sweep = (start, end, step, neighbours) => {
    for (let i = start; i !== end; i += step) {
      if (depth[i] === 0) continue;
      let least = depth[i];
      for (const [offset, cost] of neighbours) {
        const value = depth[i + offset];
        if (value + cost < least) least = value + cost;
      }
      depth[i] = least;
    }
  };
  sweep(0, depth.length, 1, [[-1, 3], [-width, 3], [-width - 1, 4], [-width + 1, 4]]);
  sweep(depth.length - 1, -1, -1, [[1, 3], [width, 3], [width + 1, 4], [width - 1, 4]]);
  return (x, y) => {
    const column = Math.floor(x / DEPTH_CELL);
    const row = Math.floor(y / DEPTH_CELL);
    if (column < 0 || row < 0 || column >= width || row >= height) return 0;
    return (depth[row * width + column] / 3) * DEPTH_CELL;
  };
}

/** Metres from (x, y) to the nearest edge of the parks or water, 0 outside. */
function getDepth(geometry, name) {
  if (!depthMaps.has(geometry)) depthMaps.set(geometry, {});
  const maps = depthMaps.get(geometry);
  maps[name] ??= makeDepthMap(geometry, name);
  return maps[name];
}

/**
 * Little round trees seen from above, each with a shadow and an inked edge.
 * @param {string[]} colours - `rare` ones are for the occasional blossom
 */
export function drawTrees(tile, { gap, colours, rare, ink, shadow }) {
  const { ctx, geometry, wideUnit: unit } = tile;
  if (tile.area("parks").shapes.length === 0) return;
  const depth = getDepth(geometry, "parks");
  const trees = scatter(tile, {
    level: tile.wideLevel,
    unit,
    gap,
    apart: gap * 0.66,
    margin: 12 * unit,
    salt: 11,
    isAllowed: ({ x, y }) => depth(x, y) > 3.4 * unit,
  });
  tile.useMetres();
  for (const { x, y, random } of trees) {
    const r = (2.9 + random(0) * 2.7) * unit;
    const isRare = random(1) < 0.035;
    const choices = isRare ? rare : colours;
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.ellipse(x + r * 0.7, y + r * 0.9, r * 1.25, r * 0.55, 0, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = choices[Math.floor(random(2) * choices.length)];
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = "#ffffff2e";
    ctx.beginPath();
    ctx.ellipse(x - r * 0.3, y - r * 0.34, r * 0.46, r * 0.34, -0.7, 0, 2 * Math.PI);
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 0.75 * unit;
    ctx.beginPath();
    ctx.arc(x, y, r, -0.5, 2.3);
    ctx.stroke();
  }
}

// How each kind of stroke runs from (x, y), as [across, down] in design pixels.
const STROKES = {
  crest: (path, x, y, l, h) => path.quadraticCurveTo(x + l / 2, y - 2 * h, x + l, y),
  ripple: (path, x, y, l, h) => {
    path.quadraticCurveTo(x + l * 0.25, y - 2 * h, x + l * 0.5, y);
    path.quadraticCurveTo(x + l * 0.75, y + 2 * h, x + l, y);
  },
  glint: (path, x, y, l) => path.lineTo(x + l, y),
};

/**
 * Short strokes on the water. All stay clear of the banks, so narrow water
 * simply has fewer.
 * @param {"crest"|"ripple"|"glint"} kind
 * @param {[number, number]} length - shortest and longest
 * @param {{colour: string, share: number}[]} inks - shares that add up to 1
 */
export function drawStrokes(tile, { kind, gap, length, height = 0, width, inks }) {
  const { ctx, geometry } = tile;
  if (tile.area("water").shapes.length === 0) return;
  const depth = getDepth(geometry, "water");
  const getLength = (point) =>
    tile.grown(length[0] + point.random(0) * (length[1] - length[0]));
  const strokes = scatter(tile, {
    level: tile.strokeLevel,
    unit: tile.strokeUnit,
    gap,
    apart: gap * 0.55,
    margin: tile.grown(length[1]),
    salt: 47,
    isAllowed: (point) => {
      const { x, y } = point;
      const l = getLength(point);
      const clear = Math.max(4, tile.grown(3));
      return [0, 0.5, 1].every((part) => depth(x + l * part, y) > clear);
    },
  });
  tile.useMetres();
  ctx.lineWidth = tile.grown(width);
  for (const point of strokes) {
    const { x, y, random } = point;
    let share = random(1);
    const ink = inks.find((option) => (share -= option.share) < 0) ?? inks[0];
    ctx.strokeStyle = ink.colour;
    ctx.beginPath();
    ctx.moveTo(x, y);
    STROKES[kind](ctx, x, y, getLength(point), tile.grown(height) * (0.7 + 0.6 * random(2)));
    ctx.stroke();
  }
}
