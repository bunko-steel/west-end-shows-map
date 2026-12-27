import { memo, useEffect, useImperativeHandle, useRef } from "react";
import {
  CORD_THICKNESS,
  LOOP_THICKNESS,
  TASSEL_LENGTH,
  createRopeAnimation,
} from "./ropeAnimation";
import "./tassel.css";

// Sizes are screen pixels. The drawing starts at the top of the bar, and the
// ring hangs from a small mount in the middle of it.
const WIDTH = 60;
const BAR_HEIGHT = 44; // --bar-height in drawer.css
const RING = { x: WIDTH / 2, y: BAR_HEIGHT / 2 };
const RING_RADIUS = 10.5;

// The light falls from the top left, as on the tassel's band.
const RING_SHINE =
  `M ${RING.x - RING_RADIUS} ${RING.y + 1} ` +
  `A ${RING_RADIUS} ${RING_RADIUS} 0 0 1 ${RING.x - 5} ${RING.y - 9.2}`;

const TAP_DISTANCE = 4; // px. Moving less than this isn't a pull.

// The tassel, drawn from the end of the cord (0, 0) downwards, then enlarged.
const TASSEL_SCALE = 1.42;
const CAP_BOTTOM = 9;
const FRINGE_TOP = 12;

const CAP =
  `M -5 ${CAP_BOTTOM} C -6.6 3.5 -4.4 -1.5 0 -1.5 ` +
  `S 6.6 3.5 5 ${CAP_BOTTOM} Z`;

// The knot: the cord's end wound three times around it, slanting like the twist
const KNOT_TURNS = [-3.7, 0, 3.7].map((y) => `M -4.6 ${y - 0.9} L 4.6 ${y + 0.9}`);
const KNOT_SHINE = "M -3 -4.8 L -0.6 -4.4 M -3 -1.1 L -0.6 -0.7 M -3 2.6 L -0.6 3";

/** Threads fanning out from the band, a little shorter towards the sides. */
function makeFringe(count, topWidth, bottomWidth, length) {
  return Array.from({ length: count }, (_, i) => {
    const side = (i / (count - 1)) * 2 - 1; // -1 on the left to 1 on the right
    const top = (side * topWidth) / 2;
    const bottom = (side * bottomWidth) / 2;
    const uneven = i % 2 === 0 ? 0 : 1.2;
    const end = FRINGE_TOP + length - Math.abs(side) ** 2 * 2.4 - uneven;
    return `M ${top} ${FRINGE_TOP - 1} C ${top * 1.5} ${FRINGE_TOP + 6} ${bottom} ${
      FRINGE_TOP + 11
    } ${bottom} ${end}`;
  }).join(" ");
}

const FRINGE_LENGTH = TASSEL_LENGTH / TASSEL_SCALE - FRINGE_TOP;
const FRINGE_BACK = makeFringe(9, 8, 17, FRINGE_LENGTH);
const FRINGE_FRONT = makeFringe(8, 7, 14, FRINGE_LENGTH - 1.5);

// Changes whenever a resize or browser zoom changes what a pixel means.
const getWindowShape = () =>
  `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}`;

/** The layers of one piece of cord, which ropeAnimation.js fills in, in order. */
function Cord({ part, thickness }) {
  return (
    <g data-part={part}>
      <path className="cord-edge" strokeWidth={thickness + 3} />
      <path className="cord" strokeWidth={thickness} />
      <path className="cord-grooves" />
      <path className="cord-shine" />
    </g>
  );
}

/**
 * The ring, cord and tassel. The ring is fixed to the bar. The cord hangs from
 * it, in front of the bar, and can be pulled.
 *
 * onPullMove gets the distance pulled since the last call, in pixels.
 * onPullEnd fires exactly once per pull, however it ends. All three also get
 * the event's time. onTap means the cord was pressed where it crosses the bar,
 * without pulling, so it was the bar they were after.
 */
function CurtainTassel({ ref, onPullStart, onPullMove, onPullEnd, onTap }) {
  const svgRef = useRef(null);
  const animationRef = useRef(null);
  const dragRef = useRef(null); // while pulling: see handlePointerDown

  useEffect(() => {
    const animation = createRopeAnimation(svgRef.current, RING);
    animationRef.current = animation;

    // Without this, a finger's pull can be taken for scrolling and cancelled.
    // Setting touch-action on the rope wasn't enough to stop that in Chrome.
    // Added by hand, because React's touch listeners can't prevent anything.
    const svg = svgRef.current;
    const keepTouch = (event) => event.preventDefault();
    svg.addEventListener("touchstart", keepTouch, { passive: false });
    return () => {
      animation.destroy();
      svg.removeEventListener("touchstart", keepTouch);
    };
  }, []);

  useImperativeHandle(ref, () => ({
    carry: (distance) => animationRef.current?.carry(distance),
  }));

  const handlePointerDown = (e) => {
    // Ignore right-clicks and extra fingers.
    if (dragRef.current || !e.isPrimary || e.button !== 0) return;
    // Capture sends us every later event, even from outside the window.
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      lastY: e.clientY,
      windowShape: getWindowShape(),
      start: { x: e.clientX, y: e.clientY },
      isTap:
        e.clientY - svgRef.current.getBoundingClientRect().top < BAR_HEIGHT,
    };
    animationRef.current.setPointer({ clientX: e.clientX, clientY: e.clientY });
    animationRef.current.setPulling(true);
    onPullStart(e.timeStamp);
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
    const { start } = drag;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > TAP_DISTANCE) {
      drag.isTap = false;
    }
    // After a resize, positions can't be compared with the last one. Skipping
    // one movement stops the drawer jumping.
    const windowShape = getWindowShape();
    if (windowShape === drag.windowShape) {
      onPullMove(e.clientY - drag.lastY, e.timeStamp);
    }
    drag.lastY = e.clientY;
    drag.windowShape = windowShape;
  };

  const handlePointerCancel = () => {
    if (dragRef.current) dragRef.current.isTap = false;
  };

  // Runs on lost capture, which covers release, cancel and the element going
  // away, and on any movement with no button held. The first one counts.
  const endPull = (e) => {
    if (dragRef.current?.pointerId !== e.pointerId) return;
    const { isTap } = dragRef.current;
    dragRef.current = null;
    animationRef.current.setPulling(false);
    animationRef.current.setPointer(null);
    onPullEnd(e.timeStamp);
    if (isTap) onTap();
  };

  const handlePointerLeave = () => {
    if (!dragRef.current) animationRef.current.setPointer(null);
  };

  return (
    <svg
      ref={svgRef}
      className="tassel"
      width={WIDTH}
      aria-hidden="true" // the Explore button does the same job
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={endPull}
      onPointerLeave={handlePointerLeave}
    >
      <defs>
        <linearGradient id="tassel-metal" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="metal-light" />
          <stop offset="0.45" className="metal-mid" />
          <stop offset="1" className="metal-dark" />
        </linearGradient>
        <linearGradient id="tassel-cap" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" className="cord-mid" />
          <stop offset="0.35" className="cord-light" />
          <stop offset="1" className="cord-dark" />
        </linearGradient>
      </defs>

      {/* ropeAnimation.js moves everything that has a data-part. */}
      <path data-part="grab" className="tassel-grab" />

      {/* The loop goes through the ring: all of it behind, then the near half
          again in front. */}
      <Cord part="loopBack" thickness={LOOP_THICKNESS} />
      <g className="tassel-fitting">
        <circle className="ring-edge" cx={RING.x} cy={RING.y} r={RING_RADIUS} />
        <circle className="tassel-ring" cx={RING.x} cy={RING.y} r={RING_RADIUS} />
        <path className="ring-shine" d={RING_SHINE} />
        <rect
          className="tassel-metal"
          x={RING.x - 4.5}
          y={RING.y - RING_RADIUS - 4}
          width="9"
          height="7.5"
          rx="2"
        />
      </g>
      <Cord part="loopFront" thickness={LOOP_THICKNESS} />

      <g className="tassel-rope">
        <Cord part="cord" thickness={CORD_THICKNESS} />
        <g data-part="knot">
          <path className="knot-edge" d={KNOT_TURNS.join(" ")} />
          <path className="knot-gap" d={KNOT_TURNS.join(" ")} />
          <path className="knot-turn" d={KNOT_TURNS.join(" ")} />
          <path className="cord-shine" d={KNOT_SHINE} />
        </g>
        <g data-part="tassel">
          <g transform={`scale(${TASSEL_SCALE})`}>
            <path className="fringe-edge" d={FRINGE_BACK} />
            <path className="fringe-back" d={FRINGE_BACK} />
            <path className="fringe-front" d={FRINGE_FRONT} />
            <path className="tassel-cap" d={CAP} />
            <rect
              className="tassel-metal"
              x="-5.5"
              y={CAP_BOTTOM - 0.5}
              width="11"
              height={FRINGE_TOP - CAP_BOTTOM + 0.5}
              rx="1.4"
            />
          </g>
        </g>
      </g>
    </svg>
  );
}

// Memo matters: the drawer re-renders when it opens, this needn't.
export default memo(CurtainTassel);
