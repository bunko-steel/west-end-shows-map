/**
 * The rope's simulation and drawing, kept apart from React because it runs
 * every frame. It sleeps when the rope is still or the tab is hidden, and
 * wakes when it is touched or the bar moves.
 *
 * All positions are measured from the bar, because the drawing is part of the
 * bar. The first node is the middle of the ring and never moves. The loop slides
 * round the ring to face whichever way the cord pulls, and the knot sits on the
 * cord itself, so the two can't come apart.
 */

import { createRope, stepRope } from "./ropePhysics";
import { drawCord, measureCord } from "./ropeShape";

export const CORD_THICKNESS = 9.5;
export const TASSEL_LENGTH = 50;

const NODE_COUNT = 12;

// Distances along the cord from the middle of the ring
const LOOP_TOP = 4.6; // inside the ring
const KNOT = 24;
const GRAB_START = 15; // past the ring, which belongs to the button
const MIN_CORD_LENGTH = KNOT + 4; // the knot then sits right on the tassel

// The loop is the same cord, pulled a little thinner where it is folded.
export const LOOP_THICKNESS = 7;
const LOOP_SHAPE = [ // [along the cord, to the side] from the knot and back
  [KNOT, -2.4],
  [19, -4.6],
  [12, -5.6],
  [6.6, -4],
  [LOOP_TOP, 0],
  [6.6, 4],
  [12, 5.6],
  [19, 4.6],
  [KNOT, 2.4],
];

// The physics always advances in equal steps, so the rope behaves the same on
// a 60 Hz and a 120 Hz screen. Gravity is applied as gravity*dt^2 each step.
const STEP_SECONDS = 1 / 60;
const MAX_STEPS_PER_FRAME = 3; // don't race to catch up after a long pause
const GRAVITY = 1400;
const DAMPING = 0.95; // speed kept each step. Lower = more friction
const CONSTRAINT_ITERATIONS = 10;
const STIFFNESS = 0.93; // enough that the cord bends in curves, never kinks

// The rope moves with the bar, so it only feels the bar speeding up or slowing
// down, as you do in a lift. INERTIA is how much of that it feels: all of it
// would throw the rope over the top of the bar.
const INERTIA = 0.1;
const MAX_TUG = 2.5; // px per step
// A real cord never hangs perfectly straight, so a tug also sets it swaying.
// Negative, so an opening drawer sends it inwards, not off the screen's edge.
const SWAY = -0.5;

const CURSOR_RADIUS = 12; // how close counts as "nearby"
const CURSOR_STRENGTH = 2; // how hard a nearby node gets pushed
// How far the tip can be held from the ring, as a share of the cord.
const MAX_REACH = 0.96;

// Stop animating once nothing has moved more than this for a while.
const STILL_DISTANCE = 0.02;
const STILL_STEPS = 20;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/**
 * @param {SVGSVGElement} svg - its height sets how far the rope hangs
 * @param {{x:number,y:number}} anchor - the middle of the ring, in px
 */
export function createRopeAnimation(svg, anchor) {
  const parts = {};
  for (const element of svg.querySelectorAll("[data-part]")) {
    parts[element.dataset.part] = element;
  }
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let nodes;
  let segmentLength;
  let pointer = null; // in window coordinates, or null when it isn't near
  let isPulling = false;
  let frame = 0;
  let lastTime = null;
  let unusedTime = 0;
  let stillSteps = 0;
  let carried = 0; // how far the bar has moved since the last step
  let lastCarried = 0; // the same, for the step before

  const hangStraight = () => {
    const { height } = svg.getBoundingClientRect();
    const space = height - anchor.y - TASSEL_LENGTH;
    segmentLength = Math.max(space, MIN_CORD_LENGTH) / (NODE_COUNT - 1);
    nodes = createRope(anchor, NODE_COUNT, segmentLength);
  };

  // Done every frame, not when the pointer moves, because the drawing itself
  // slides with the bar in between.
  const toLocal = ({ clientX, clientY }) => {
    const rect = svg.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  /** Draws one piece of cord: its outline, colour, twist and highlights. */
  const drawPiece = (group, line, thickness, piece) => {
    const { cord, grooves, shine } = drawCord(line, thickness, piece);
    const [edge, body, dark, light] = group.children;
    edge.setAttribute("d", cord);
    body.setAttribute("d", cord);
    dark.setAttribute("d", grooves);
    light.setAttribute("d", shine);
    return cord;
  };

  const drawLoop = (knot) => {
    const dx = (knot.x - anchor.x) / KNOT;
    const dy = (knot.y - anchor.y) / KNOT;
    const loop = measureCord(
      LOOP_SHAPE.map(([along, side]) => ({
        x: anchor.x + dx * along + dy * side,
        y: anchor.y + dy * along - dx * side,
      }))
    );
    // All of it goes behind the ring, then half of it again in front.
    drawPiece(parts.loopBack, loop, LOOP_THICKNESS);
    drawPiece(parts.loopFront, loop, LOOP_THICKNESS, { to: loop.length / 2 });
  };

  const place = (part, { x, y }, angle) =>
    part.setAttribute(
      "transform",
      `translate(${x} ${y}) rotate(${(angle * 180) / Math.PI - 90})`
    );

  const draw = () => {
    const line = measureCord(nodes);
    const knot = line.at(KNOT, 0);
    const beforeKnot = line.at(KNOT - 3, 0);
    const afterKnot = line.at(KNOT + 3, 0);
    drawPiece(parts.cord, line, CORD_THICKNESS, { from: KNOT });
    drawLoop(knot);
    place(
      parts.knot,
      knot,
      Math.atan2(afterKnot.y - beforeKnot.y, afterKnot.x - beforeKnot.x)
    );

    const tip = nodes.at(-1);
    const beforeTip = nodes.at(-3);
    const angle = Math.atan2(tip.y - beforeTip.y, tip.x - beforeTip.x);
    place(parts.tassel, tip, angle);
    // What you can grab follows the rope, so it never blocks the map beside it.
    const { cord } = drawCord(line, CORD_THICKNESS, { from: GRAB_START });
    const endX = tip.x + Math.cos(angle) * TASSEL_LENGTH;
    const endY = tip.y + Math.sin(angle) * TASSEL_LENGTH;
    parts.grab.setAttribute("d", `${cord} L ${endX} ${endY}`);
  };

  const holdTip = (tip, cursor) => {
    const dx = cursor.x - anchor.x;
    const dy = cursor.y - anchor.y;
    const reach = segmentLength * (NODE_COUNT - 1) * MAX_REACH;
    const scale = Math.min(1, reach / (Math.hypot(dx, dy) || 1));
    tip.x = anchor.x + dx * scale;
    tip.y = anchor.y + dy * scale;
  };

  const feelBar = (moved) => {
    const change = (moved - lastCarried) * INERTIA;
    lastCarried = moved;
    const tug = clamp(change, -MAX_TUG, MAX_TUG);
    if (tug === 0) return;
    nodes.forEach((node, i) => {
      if (node.pinned) return;
      node.y -= tug;
      node.x += tug * SWAY * (i / (NODE_COUNT - 1));
    });
  };

  const step = (cursor, moved) => {
    feelBar(moved);
    const tip = nodes.at(-1);
    tip.pinned = isPulling;
    if (isPulling) holdTip(tip, cursor);
    const before = nodes.map(({ x, y }) => ({ x, y }));

    stepRope(nodes, {
      gravity: GRAVITY * STEP_SECONDS * STEP_SECONDS,
      damping: DAMPING,
      segmentLength,
      iterations: CONSTRAINT_ITERATIONS,
      stiffness: STIFFNESS,
      cursor,
      cursorRadius: CURSOR_RADIUS,
      cursorStrength: CURSOR_STRENGTH,
    });

    const isStill = nodes.every(
      (node, i) =>
        Math.hypot(node.x - before[i].x, node.y - before[i].y) < STILL_DISTANCE
    );
    stillSteps = isStill ? stillSteps + 1 : 0;
  };

  const tick = (time) => {
    frame = 0;
    if (reducedMotion.matches && !isPulling) {
      // No swinging: the rope only moves while it is being held.
      hangStraight();
      draw();
      return;
    }

    unusedTime += lastTime === null ? STEP_SECONDS : (time - lastTime) / 1000;
    unusedTime = Math.min(unusedTime, STEP_SECONDS * MAX_STEPS_PER_FRAME);
    lastTime = time;
    const cursor = pointer && toLocal(pointer);
    // The small allowance stops 60 Hz timing noise from skipping a step.
    const steps = Math.floor(unusedTime / STEP_SECONDS + 0.05);
    for (let i = 0; i < steps; i++) step(cursor, carried / steps);
    if (steps > 0) carried = 0;
    unusedTime = Math.max(0, unusedTime - steps * STEP_SECONDS);
    draw();

    if (stillSteps < STILL_STEPS) frame = requestAnimationFrame(tick);
  };

  const wake = () => {
    stillSteps = 0;
    if (frame || document.hidden) return;
    lastTime = null;
    unusedTime = 0;
    frame = requestAnimationFrame(tick);
  };

  const handleVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else {
      wake();
    }
  };
  document.addEventListener("visibilitychange", handleVisibility);

  // Reports once straight away, then whenever CSS changes the rope's length.
  const observer = new ResizeObserver(() => {
    hangStraight();
    draw();
    wake();
  });
  observer.observe(svg);
  hangStraight();
  draw();

  return {
    setPointer(next) {
      pointer = next;
      wake();
    },
    setPulling(next) {
      isPulling = next;
      wake();
    },
    /** The bar moved down by this many pixels, taking the rope with it. */
    carry(distance) {
      carried += distance;
      wake();
    },
    destroy() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", handleVisibility);
    },
  };
}
