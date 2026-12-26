/**
 * Draws a twisted cord along a chain of points, as SVG path strings.
 *
 * The points are joined by one smooth curve, and the twist is laid across that
 * curve at even distances. Bending the cord therefore bends the whole pattern,
 * with no joints to show.
 */

const TWIST_LENGTH = 4.6; // px between one strand and the next
const TWIST_SLANT = 2.1; // px each strand runs along the cord, to either side
const CURVE_STEPS = 5; // points added between each pair of nodes

const round = (value) => Math.round(value * 100) / 100;
const toText = (points) =>
  points.map(({ x, y }) => `${round(x)} ${round(y)}`).join(" L ");

/** A smooth (Catmull-Rom) curve that passes through every node. */
function smooth(nodes) {
  const points = [nodes[0]];
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[Math.max(i - 1, 0)];
    const b = nodes[i];
    const c = nodes[i + 1];
    const d = nodes[Math.min(i + 2, nodes.length - 1)];
    const blend = (t, key) =>
      0.5 *
      (2 * b[key] +
        (c[key] - a[key]) * t +
        (2 * a[key] - 5 * b[key] + 4 * c[key] - d[key]) * t ** 2 +
        (3 * b[key] - a[key] - 3 * c[key] + d[key]) * t ** 3);
    for (let step = 1; step <= CURVE_STEPS; step++) {
      const t = step / CURVE_STEPS;
      points.push({ x: blend(t, "x"), y: blend(t, "y") });
    }
  }
  return points;
}

/** Lets you ask for the place a given distance along a line of points. */
function measureLine(points) {
  const distances = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    distances.push(distances[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const length = distances.at(-1);
  let i = 1; // callers move forwards, so carry on from the last place

  /** The point `across` px to the right of the line, `along` px down it. */
  const at = (along, across) => {
    const distance = Math.min(Math.max(along, 0), length);
    while (i > 1 && distances[i - 1] > distance) i--;
    while (i < points.length - 1 && distances[i] < distance) i++;
    const a = points[i - 1];
    const b = points[i];
    const span = distances[i] - distances[i - 1] || 1;
    const t = (distance - distances[i - 1]) / span;
    const dx = (b.x - a.x) / span;
    const dy = (b.y - a.y) / span;
    return {
      x: a.x + (b.x - a.x) * t + dy * across,
      y: a.y + (b.y - a.y) * t - dx * across,
    };
  };
  return { length, at };
}

/**
 * @param {{x:number,y:number}[]} nodes
 * @param {number} thickness
 * @returns {{ cord: string, grooves: string, shine: string }} the cord's centre
 *   line, the dark lines between its strands, and a soft light on each strand
 */
export function buildCord(nodes, thickness) {
  const points = smooth(nodes);
  const { length, at } = measureLine(points);
  const edge = thickness / 2;
  let grooves = "";
  let shine = "";
  for (let s = TWIST_LENGTH / 2; s < length; s += TWIST_LENGTH) {
    grooves += `M ${toText([
      at(s - TWIST_SLANT, -edge),
      at(s - TWIST_SLANT * 0.4, -edge * 0.5),
      at(s + TWIST_SLANT * 0.4, edge * 0.5),
      at(s + TWIST_SLANT, edge),
    ])} `;
    const middle = s + TWIST_LENGTH / 2;
    if (middle > length) break;
    shine += `M ${toText([
      at(middle - TWIST_SLANT * 0.5, -edge * 0.55),
      at(middle + TWIST_SLANT * 0.2, edge * 0.15),
    ])} `;
  }
  return { cord: `M ${toText(points)}`, grooves, shine };
}
