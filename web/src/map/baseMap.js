/**
 * Draws parks, water, roads and tube lines on canvas.
 *
 * Shapes become Path2D objects once, in world metres. Each frame only changes
 * the camera, so panning never rebuilds geometry.
 */

// Roads are grouped in squares so zoomed-in views skip what is off screen.
const TILE_METRES = 700;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

// These two share nearly all their track with other lines. Drawn slightly wider
// and underneath, they show as thin edges instead of disappearing.
const TUBE_LINE_WIDTHS = {
  "Circle line": 1.7,
  "Hammersmith & City line": 1.35,
};
const tubeWidth = (line) => TUBE_LINE_WIDTHS[line.name] ?? 1;

function addShape(path, points, close) {
  path.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) {
    path.lineTo(points[i], points[i + 1]);
  }
  if (close) path.closePath();
}

function toPath(shapes, close) {
  const path = new Path2D();
  shapes.forEach((points) => addShape(path, points, close));
  return path;
}

/** Splits lines into tiles: one path each, with the box it really covers. */
function toTiles(shapes) {
  const tiles = new Map();
  for (const points of shapes) {
    const column = Math.floor(points[0] / TILE_METRES);
    const row = Math.floor(points[1] / TILE_METRES);
    const key = `${column},${row}`;
    if (!tiles.has(key)) {
      tiles.set(key, {
        path: new Path2D(),
        minX: Infinity,
        maxX: -Infinity,
        minY: Infinity,
        maxY: -Infinity,
      });
    }
    const tile = tiles.get(key);
    addShape(tile.path, points, false);
    for (let i = 0; i < points.length; i += 2) {
      tile.minX = Math.min(tile.minX, points[i]);
      tile.maxX = Math.max(tile.maxX, points[i]);
      tile.minY = Math.min(tile.minY, points[i + 1]);
      tile.maxY = Math.max(tile.maxY, points[i + 1]);
    }
  }
  return [...tiles.values()];
}

export function buildGeometry({ layers, tubeLines }) {
  return {
    parks: toPath(layers.parks, true),
    water: toPath(layers.water, true),
    roundabouts: toPath(layers.roundabouts, true),
    roadsMinor: toTiles(layers.roadsMinor),
    roadsMain: toTiles(layers.roadsMain),
    tubeLines: tubeLines
      .map((line) => ({
        colour: line.colour,
        width: tubeWidth(line),
        path: toPath(line.segments, false),
      }))
      .sort((a, b) => b.width - a.width),
  };
}

/** Sizes the canvas in real screen pixels, and points it at the camera. */
function prepare(canvas, view, size) {
  const { pixelRatio } = size;
  const width = Math.round(size.width * pixelRatio);
  const height = Math.round(size.height * pixelRatio);
  // Setting the size, even to the same value, clears and reallocates it.
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const ctx = canvas.getContext("2d");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const scale = view.k * pixelRatio;
  ctx.setTransform(scale, 0, 0, scale, view.x * pixelRatio, view.y * pixelRatio);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  return ctx;
}

function strokeTiles(ctx, tiles, view, size) {
  const minX = -view.x / view.k;
  const minY = -view.y / view.k;
  const maxX = minX + size.width / view.k;
  const maxY = minY + size.height / view.k;
  for (const tile of tiles) {
    const isVisible =
      tile.maxX >= minX &&
      tile.minX <= maxX &&
      tile.maxY >= minY &&
      tile.minY <= maxY;
    if (isVisible) ctx.stroke(tile.path);
  }
}

export function drawStreets(canvas, geometry, theme, view, size) {
  const ctx = prepare(canvas, view, size);
  const { colors } = theme;

  ctx.fillStyle = colors.park;
  ctx.fill(geometry.parks);
  ctx.fillStyle = colors.water;
  ctx.fill(geometry.water);

  // Lines thicken gently with zoom. Dividing by k turns pixels into metres.
  const mainWidth = clamp(2.3 * Math.sqrt(view.k), 1.2, 6);
  ctx.strokeStyle = colors.roadMinor;
  ctx.lineWidth = Math.max(mainWidth * 0.4, 0.6) / view.k;
  strokeTiles(ctx, geometry.roadsMinor, view, size);
  ctx.strokeStyle = colors.roadMain;
  ctx.lineWidth = mainWidth / view.k;
  strokeTiles(ctx, geometry.roadsMain, view, size);
  ctx.fillStyle = colors.roadMain;
  ctx.fill(geometry.roundabouts);
}

// Transport for London's own colours, which can match a theme's roads or land.
// A thin edge in the theme's colour keeps every line distinct from both.
const TUBE_EDGE = 1; // screen pixels each side

export function drawTubeLines(canvas, geometry, theme, view, size) {
  const ctx = prepare(canvas, view, size);
  const baseWidth = clamp(2.2 * Math.sqrt(view.k), 1.5, 3.6);
  // Every edge goes down before any line, so crossings stay clean.
  ctx.strokeStyle = theme.colors.tubeEdge;
  for (const line of geometry.tubeLines) {
    ctx.lineWidth = (baseWidth * line.width + 2 * TUBE_EDGE) / view.k;
    ctx.stroke(line.path);
  }
  for (const line of geometry.tubeLines) {
    ctx.strokeStyle = line.colour;
    ctx.lineWidth = (baseWidth * line.width) / view.k;
    ctx.stroke(line.path);
  }
}
