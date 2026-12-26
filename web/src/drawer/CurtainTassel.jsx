import { memo, useEffect, useRef, useState } from "react";
import { buildRope, buildRopeFromPoints } from "./ropeShape";
import { createRope, stepRope } from "./ropePhysics";

const WIDTH = 82;
const HEIGHT = 188;
const CX = 41;
const CY = 23;

// Anchor or rope to the functions drawer
const ANCHOR = { x: CX, y: CY };

// Rope constants
const NODE_COUNT = 12;
const ROPE_LENGTH = 120;
const SEGMENT_LENGTH = ROPE_LENGTH / (NODE_COUNT - 1);
const ROPE_THICKNESS = 10;
// How many overlapping quads buildRopeFromPoints() produces for this chain
const ROPE_SEGMENT_COUNT = NODE_COUNT - 1;

// The physics always advances in equal steps, so the rope behaves the same on
// a 60 Hz and a 120 Hz screen. Gravity is applied as gravity*dt^2 each step.
const STEP_SECONDS = 1 / 60;
const MAX_STEPS_PER_FRAME = 3; // don't race to catch up after a long pause
const GRAVITY = 700;
// Higher damping = more friction
const DAMPING = 0.9;
const CONSTRAINT_ITERATIONS = 8;

// Constant for effect of cursor on rope
const CURSOR_RADIUS = 10; // how close counts as "nearby"
const CURSOR_STRENGTH = 2; // how hard a nearby node gets pushed
// How far the tip can be pinned from the anchor while dragging.
const MAX_PIN_DISTANCE = ROPE_LENGTH * 0.95;

// Stop animating once nothing has moved more than this for a while.
const STILL_DISTANCE = 0.02;
const STILL_STEPS = 20;

const RING_R = 5.8;
const COIL_R = 9;

const COIL_THICKNESS = 5.5;

const STRAND_COUNT = 7;
const MAX_SPREAD = 18;
const MAX_DROP = 36;

function circlePathD(cx, cy, r) {
  return `M ${cx - r} ${cy} A ${r} ${r} 0 1 0 ${
    cx + r
  } ${cy} A ${r} ${r} 0 1 0 ${cx - r} ${cy}`;
}

// Build the ring and rope once, relative to a local (0,0)
// Whenever drawer moves, move the whole group, not rebuilding and rerendering the strands every time
function buildStaticParts() {
  const coil = buildRope(circlePathD(ANCHOR.x, ANCHOR.y - COIL_R, COIL_R), {
    step: 3.5,
    thickness: COIL_THICKNESS,
    fixGaps: true,
  });

  const fringe = Array.from({ length: STRAND_COUNT }, (_, i) => {
    const t = i / (STRAND_COUNT - 1);
    const centered = t - 0.5; // -0.5 (leftmost) .. 0.5 (rightmost)

    const tipX = centered * MAX_SPREAD * 2;
    const tipY = 2 + MAX_DROP * (1 - Math.abs(centered) * 0.45);
    const bulge = centered * MAX_SPREAD * 0.9;
    const midY = 2 + (tipY - 2) * 0.5;
    const d = `M 0 2 Q ${bulge} ${midY} ${tipX} ${tipY}`;
    const thickness = 4.2 - Math.abs(centered) * 2.4;

    return {
      key: `fringe-${i}`,
      segments: buildRope(d, { step: 3.5, thickness, fixGaps: true }),
    };
  });

  return { coil, fringe };
}

const getTip = (nodes) => nodes[nodes.length - 1];

function clampToReach({ x, y }) {
  const dx = x - ANCHOR.x;
  const dy = y - ANCHOR.y;
  const distance = Math.hypot(dx, dy);
  const scale = Math.min(1, MAX_PIN_DISTANCE / (distance || 1));
  return { x: ANCHOR.x + dx * scale, y: ANCHOR.y + dy * scale };
}

/**
 * The rope's simulation and drawing, kept apart from React because it runs
 * every frame. It sleeps when the rope is still or the tab is hidden, and
 * wake() starts it again.
 */
function createRopeAnimation({ svg, ropePaths, tassel }) {
  const nodes = createRope(ANCHOR, NODE_COUNT, SEGMENT_LENGTH);
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  // Pointer position in window coordinates, or null when it isn't near.
  let pointer = null;
  let isPulling = false;
  let frame = 0;
  let lastTime = null;
  let unusedTime = 0;
  let stillSteps = 0;

  // Convert to the rope's own units. Done every frame, not when the pointer
  // moves, because the rope itself slides with the drawer in between.
  const toLocal = ({ clientX, clientY }) => {
    const rect = svg.getBoundingClientRect();
    return {
      x: (clientX - rect.left) * (WIDTH / rect.width),
      y: (clientY - rect.top) * (HEIGHT / rect.height),
    };
  };

  const draw = () => {
    buildRopeFromPoints(nodes, ROPE_THICKNESS, true).forEach((segment, i) => {
      ropePaths[i].setAttribute("d", segment.pathD);
    });
    const tip = getTip(nodes);
    const beforeTip = nodes[nodes.length - 2];
    const angle = Math.atan2(tip.y - beforeTip.y, tip.x - beforeTip.x);
    const rotation = (angle - Math.PI / 2) * (180 / Math.PI);
    tassel.setAttribute(
      "transform",
      `translate(${tip.x} ${tip.y}) rotate(${rotation})`
    );
  };

  const step = (cursor) => {
    const tip = getTip(nodes);
    tip.pinned = isPulling;
    if (isPulling) Object.assign(tip, clampToReach(cursor));
    const before = nodes.map(({ x, y }) => ({ x, y }));

    stepRope(nodes, {
      gravity: GRAVITY * STEP_SECONDS * STEP_SECONDS,
      damping: DAMPING,
      segmentLength: SEGMENT_LENGTH,
      iterations: CONSTRAINT_ITERATIONS,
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

  const hangStraight = () => {
    createRope(ANCHOR, NODE_COUNT, SEGMENT_LENGTH).forEach((node, i) =>
      Object.assign(nodes[i], node)
    );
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
    while (unusedTime >= STEP_SECONDS * 0.95) {
      step(cursor);
      unusedTime = Math.max(0, unusedTime - STEP_SECONDS);
    }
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
  draw();
  wake();

  return {
    setPointer(next) {
      pointer = next;
      wake();
    },
    setPulling(next) {
      isPulling = next;
      wake();
    },
    destroy() {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", handleVisibility);
    },
  };
}

// Changes whenever a resize or browser zoom changes what a pixel means.
const getWindowShape = () =>
  `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}`;

/**
 * onPullMove gets the distance pulled since the last call, in pixels.
 * onPullEnd fires exactly once per pull, however it ends.
 */
function CurtainTassel({ onPullStart, onPullMove, onPullEnd }) {
  const svgRef = useRef(null);
  const ropeRef = useRef(null);
  const tasselRef = useRef(null);
  const animationRef = useRef(null);
  const dragRef = useRef(null); // { pointerId, lastY, windowShape } while pulling
  const [{ coil, fringe }] = useState(buildStaticParts);

  useEffect(() => {
    const animation = createRopeAnimation({
      svg: svgRef.current,
      ropePaths: ropeRef.current.children,
      tassel: tasselRef.current,
    });
    animationRef.current = animation;
    return () => animation.destroy();
  }, []);

  const handlePointerDown = (e) => {
    // Ignore right-clicks and extra fingers.
    if (dragRef.current || !e.isPrimary || e.button !== 0) return;
    // Capture sends us every later event, even from outside the window.
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      lastY: e.clientY,
      windowShape: getWindowShape(),
    };
    animationRef.current.setPointer({ clientX: e.clientX, clientY: e.clientY });
    animationRef.current.setPulling(true);
    onPullStart();
  };

  const handlePointerMove = (e) => {
    const drag = dragRef.current;
    if (drag && drag.pointerId !== e.pointerId) return;
    if (drag && e.buttons === 0) {
      // The release was never reported, for example because a menu opened.
      endPull(e);
      return;
    }
    animationRef.current.setPointer({ clientX: e.clientX, clientY: e.clientY });
    if (!drag) return;
    // After a resize, positions can't be compared with the last one. Skipping
    // one movement stops the drawer jumping.
    const windowShape = getWindowShape();
    if (windowShape === drag.windowShape) onPullMove(e.clientY - drag.lastY);
    drag.lastY = e.clientY;
    drag.windowShape = windowShape;
  };

  // Runs on lost capture, which covers release, cancel and the element going
  // away, and on any movement with no button held. The first one counts.
  const endPull = (e) => {
    if (dragRef.current?.pointerId !== e.pointerId) return;
    dragRef.current = null;
    animationRef.current.setPulling(false);
    animationRef.current.setPointer(null);
    onPullEnd();
  };

  const handlePointerLeave = () => {
    if (!dragRef.current) animationRef.current.setPointer(null);
  };

  return (
    <svg
      ref={svgRef}
      className="tassel"
      width={WIDTH}
      height={HEIGHT}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      aria-hidden="true" // the Functions button does the same job
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onLostPointerCapture={endPull}
      onPointerLeave={handlePointerLeave}
    >
      {/* What you can grab: a comfortable width, but not the whole corner. */}
      <rect x={CX - 24} width="48" height={HEIGHT} fill="transparent" />
      <g stroke="var(--rope-edge)" strokeWidth="1" strokeLinejoin="round">
        <g ref={ropeRef} fill="var(--rope)">
          {Array.from({ length: ROPE_SEGMENT_COUNT }, (_, i) => (
            <path key={i} />
          ))}
        </g>
        <g ref={tasselRef}>
          {fringe.map((strand) =>
            strand.segments.map((seg, i) => (
              <path
                key={`${strand.key}-${i}`}
                d={seg.pathD}
                fill="var(--rope)"
              />
            ))
          )}
          <circle
            r={RING_R}
            fill="none"
            stroke="var(--rope-metal)"
            strokeWidth="2.8"
          />
        </g>
        {coil.map((seg, i) => (
          <path key={`coil-${i}`} d={seg.pathD} fill="var(--rope-metal)" />
        ))}
      </g>
    </svg>
  );
}

// Memo matters: the drawer re-renders on every pull movement, this needn't.
export default memo(CurtainTassel);
