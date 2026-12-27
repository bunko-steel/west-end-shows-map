/**
 * Draws a twisted cord along a chain of points, as SVG path strings.
 *
 * The points are joined by one smooth curve, and the twist is laid across that
 * curve at even distances. Bending the cord therefore bends the whole pattern,
 * with no joints to show.
 */

const FULL_THICKNESS = 9.5; // px. A thinner cord has a finer twist to match
const TWIST_LENGTH = 6.8; // px between one strand and the next
const TWIST_SLANT = 3.2; // px each strand runs along the cord, to either side
const CURVE_STEPS = 5; // points added between each pair of nodes
const CENTRE_STEP = 1.5; // px between points on the centre line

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
 * Measures a cord through these nodes, ready for drawCord. Its at() gives any
 * place along it.
 */
export const measureCord = (nodes) => measureLine(smooth(nodes));

/**
 * The twist is always counted from the cord's beginning, so two pieces of one
 * cord match where they meet.
 *
 * @param {ReturnType<typeof measureCord>} line
 * @param {number} thickness
 * @param {{ from?: number, to?: number }} [piece] - which part to draw, in px
 * @returns {{ cord: string, grooves: string, shine: string }} the cord's centre
 *   line, the dark lines between its strands, and a soft light on each strand
 */
export function drawCord({ length, at }, thickness, { from = 0, to = length } = {}) {
  const edge = thickness / 2;
  const scale = thickness / FULL_THICKNESS;
  const twist = TWIST_LENGTH * scale;
  const slant = TWIST_SLANT * scale;
  const centre = [];
  const count = Math.max(1, Math.ceil((to - from) / CENTRE_STEP));
  for (let i = 0; i <= count; i++) {
    centre.push(at(from + ((to - from) * i) / count, 0));
  }
  let grooves = "";
  let shine = "";
  const first = Math.max(0, Math.floor(from / twist));
  for (let s = (first + 0.5) * twist; s < to; s += twist) {
    if (s >= from) {
      grooves += `M ${toText([
        at(s - slant, -edge),
        at(s - slant * 0.4, -edge * 0.5),
        at(s + slant * 0.4, edge * 0.5),
        at(s + slant, edge),
      ])} `;
    }
    const middle = s + twist / 2;
    if (middle < from || middle > to) continue;
    shine += `M ${toText([
      at(middle - slant * 0.5, -edge * 0.55),
      at(middle + slant * 0.2, edge * 0.15),
    ])} `;
  }
  return { cord: `M ${toText(centre)}`, grooves, shine };
}
