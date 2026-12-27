/**
 * Turns the map file into shapes that are quick to draw. Runs once, in the
 * worker. Everything is in world metres (see projection.js).
 *
 * An area (parks or water) is many shapes that may touch or overlap. They are
 * always filled together, so they merge. Each also has a `bank`: only the parts
 * of its outline that you'd see once they have merged.
 */

import { unpackShape, world } from "../projection";

// Roads are grouped in squares, so a tile skips everything far away.
const CHUNK_METRES = 350;
const EDGE = 0.5; // metres. Closer than this to the map's edge counts as on it
const OUTSIDE = 300; // metres that areas continue past the map's edge
// Metres to step across an outline to see what is on the other side. More for
// water, whose pieces don't meet perfectly, than for parks beside each other.
const STEP_OUT = { parks: 1, water: 5 };

const LINE_LAYERS = ["roadsMinor", "roadsMain", "bridgesMinor", "bridgesMain"];

// These two share nearly all their track with other lines. Drawn slightly wider
// and underneath, they show as thin edges instead of disappearing.
const TUBE_LINE_WIDTHS = {
  "Circle line": 1.7,
  "Hammersmith & City line": 1.35,
};

function getBox(points) {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (let i = 0; i < points.length; i += 2) {
    box.minX = Math.min(box.minX, points[i]);
    box.maxX = Math.max(box.maxX, points[i]);
    box.minY = Math.min(box.minY, points[i + 1]);
    box.maxY = Math.max(box.maxY, points[i + 1]);
  }
  return box;
}

export const boxesMeet = (a, b, margin = 0) =>
  a.maxX + margin >= b.minX &&
  a.minX - margin <= b.maxX &&
  a.maxY + margin >= b.minY &&
  a.minY - margin <= b.maxY;

function addLine(path, points) {
  path.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) {
    path.lineTo(points[i], points[i + 1]);
  }
}

function isInside(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
    const [ax, ay, bx, by] = [points[i], points[i + 1], points[j], points[j + 1]];
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) {
      inside = !inside;
    }
  }
  return inside;
}

/** How far to move a point that is on the map's edge so it lies well outside. */
function getPush(x, y) {
  const dx = x < EDGE ? -OUTSIDE : x > world.width - EDGE ? OUTSIDE : 0;
  const dy = y < EDGE ? -OUTSIDE : y > world.height - EDGE ? OUTSIDE : 0;
  return dx || dy ? { dx, dy } : null;
}

/**
 * The file's shapes stop at the map's edge. Continuing them outside means that
 * banks, shadows and river bands never follow that edge as if it were a shore.
 */
function makeAreaShape(points) {
  const count = points.length / 2;
  const pushes = Array.from({ length: count }, (_, i) =>
    getPush(points[2 * i], points[2 * i + 1])
  );
  const path = new Path2D();
  let area = 0;
  let perimeter = 0;
  const edges = [];
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    const [x, y] = [points[2 * i], points[2 * i + 1]];
    const [nextX, nextY] = [points[2 * next], points[2 * next + 1]];
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
    const push = pushes[i];
    if (push) path.lineTo(x + push.dx, y + push.dy);
    if (push && !pushes[next]) path.lineTo(x, y);

    area += (x * nextY - nextX * y) / 2;
    perimeter += Math.hypot(nextX - x, nextY - y);
    if (!(push && pushes[next])) edges.push([x, y, nextX, nextY]);
  }
  path.closePath();
  return {
    points,
    path,
    edges,
    box: getBox(points),
    side: Math.sign(area) || 1, // which way round the points run
    // For anything long and thin, such as a river, this is half its width.
    halfWidth: Math.abs(area) / (perimeter || 1),
  };
}

/**
 * Leaves out the outlines hidden where a shape touches or overlaps another, and
 * slits too thin to matter, such as the piers of a bridge.
 */
function addBank(shape, shapes, stepOut) {
  const near = shapes.filter(({ box }) => boxesMeet(box, shape.box, stepOut));
  shape.bank = new Path2D();
  let end = null;
  for (const [ax, ay, bx, by] of shape.edges) {
    const length = Math.hypot(bx - ax, by - ay) || 1;
    const x = (ax + bx) / 2 + ((by - ay) / length) * stepOut * shape.side;
    const y = (ay + by) / 2 - ((bx - ax) / length) * stepOut * shape.side;
    const isHidden = near.some(
      ({ box, points }) =>
        x > box.minX &&
        x < box.maxX &&
        y > box.minY &&
        y < box.maxY &&
        isInside(x, y, points)
    );
    if (isHidden) continue;
    if (end?.[0] !== ax || end[1] !== ay) shape.bank.moveTo(ax, ay);
    shape.bank.lineTo(bx, by);
    end = [bx, by];
  }
  delete shape.edges;
}

function makeArea(packedShapes, stepOut) {
  const shapes = packedShapes.map((packed) => makeAreaShape(unpackShape(packed)));
  shapes.forEach((shape) => addBank(shape, shapes, stepOut));
  shapes.forEach((shape) => delete shape.points);
  return shapes;
}

/** Splits lines into squares: one path each, with the box it really covers. */
function makeLines(packedLines) {
  const chunks = new Map();
  for (const packed of packedLines) {
    const points = unpackShape(packed);
    const column = Math.floor(points[0] / CHUNK_METRES);
    const row = Math.floor(points[1] / CHUNK_METRES);
    const key = `${column},${row}`;
    const box = getBox(points);
    const chunk = chunks.get(key);
    if (!chunk) {
      const path = new Path2D();
      addLine(path, points);
      chunks.set(key, { path, box });
      continue;
    }
    addLine(chunk.path, points);
    chunk.box = {
      minX: Math.min(chunk.box.minX, box.minX),
      minY: Math.min(chunk.box.minY, box.minY),
      maxX: Math.max(chunk.box.maxX, box.maxX),
      maxY: Math.max(chunk.box.maxY, box.maxY),
    };
  }
  return [...chunks.values()];
}

/** @param {object} map - mapData.json. @param {object} tube - tubeData.json */
export function buildGeometry(map, tube) {
  const { layers } = map;
  return {
    areas: {
      parks: makeArea(layers.parks, STEP_OUT.parks),
      water: makeArea(layers.water, STEP_OUT.water),
    },
    lines: Object.fromEntries(
      LINE_LAYERS.map((name) => [name, makeLines(layers[name])])
    ),
    tubeLines: tube.lines
      .map(({ name, colour, segments }) => {
        const path = new Path2D();
        segments.forEach((packed) => addLine(path, unpackShape(packed)));
        return { colour, path, width: TUBE_LINE_WIDTHS[name] ?? 1 };
      })
      .sort((a, b) => b.width - a.width),
  };
}
