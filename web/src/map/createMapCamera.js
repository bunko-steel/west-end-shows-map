/**
 * Connects gestures and window size to a single camera.
 *
 * The camera lives outside React state on purpose: it changes on every frame
 * of a drag, and re-rendering components that often is what made the map slow.
 * Instead, onChange(view, size) tells the drawing code to repaint.
 */

import { select } from "d3-selection";
import { zoom as d3Zoom, zoomIdentity } from "d3-zoom";
import { observeSize } from "../shared/observeSize";
import { findClearView, panIntoOpen } from "./clearSpot";
import {
  constrainView,
  getCentre,
  getScaleLimits,
  isInSight,
  panClearOf,
  panInside,
  viewFromBox,
  viewFromCentre,
} from "./camera";

// Uncovering a theatre: quick at first, then settling.
const GLIDE_MS = 450;
const easeOut = (t) => 1 - (1 - t) ** 3;

// Travelling to a place chosen in the drawer: longer trips take longer.
const MIN_TRAVEL_MS = 350;
const MAX_TRAVEL_MS = 900;
const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const toTransform = ({ x, y, k }) => zoomIdentity.translate(x, y).scale(k);

export function createMapCamera(element, { initialBox, onChange }) {
  const selection = select(element);
  let size = null;
  let view = null;
  // The view the visitor last chose. Resizing works from this, so passing
  // through an awkward window shape doesn't permanently change their zoom.
  let chosen = null;
  let frame = 0;
  let isMovedByCode = false;
  let moveFrame = 0; // not 0 while the map is moving by itself
  // What a ticket is open for: { point, box, measure, margins, isKept }
  let subject = null;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  const draw = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    onChange(view, size);
  };

  /** Notes the visitor's choice of view, and whether it shows the subject. */
  const choose = (next) => {
    chosen = { centre: getCentre(next, size), k: next.k };
    if (subject) {
      subject.isKept = isInSight(subject.point, subject.box, next, size);
    }
  };

  const stopMoving = () => {
    cancelAnimationFrame(moveFrame);
    moveFrame = 0;
  };

  const zoom = d3Zoom()
    .extent(() => [
      [0, 0],
      [size.width, size.height],
    ])
    // d3 applies this to gestures only, not to transforms set from code.
    .constrain((transform) => toTransform(constrainView(transform, size)))
    .on("start", () => {
      if (isMovedByCode || !moveFrame) return;
      // The visitor took hold of the map on the way, so this is their view now.
      stopMoving();
      choose(view);
    })
    .on("zoom", ({ transform }) => {
      view = constrainView(transform, size);
      if (!isMovedByCode) choose(view);
      // Several pointer events can arrive per frame; draw once.
      if (!frame) frame = requestAnimationFrame(draw);
    });
  if (reducedMotion.matches) zoom.duration(0);

  // Every view set from code goes through here, already constrained.
  // d3's sourceEvent can't tell us that: mid-gesture it still holds the gesture.
  const setView = (next) => {
    isMovedByCode = true;
    selection.call(zoom.transform, toTransform(next));
    isMovedByCode = false;
  };

  /** Moves to a view over time. viewAt(0 to 1) gives the steps on the way. */
  const moveTo = (next, duration, viewAt) => {
    stopMoving();
    choose(next);
    if (reducedMotion.matches || document.hidden) {
      setView(next);
      return;
    }
    const startTime = performance.now();
    const step = (time) => {
      const progress = clamp((time - startTime) / duration, 0, 1);
      moveFrame = progress < 1 ? requestAnimationFrame(step) : 0;
      setView(progress < 1 ? viewAt(progress) : next);
      draw();
    };
    moveFrame = requestAnimationFrame(step);
  };

  /** Slides to a view. Between two allowed views, every step is allowed too. */
  const glideTo = (next) => {
    const from = view;
    moveTo(next, GLIDE_MS, (progress) => {
      const done = easeOut(progress);
      return {
        k: from.k + (next.k - from.k) * done,
        x: from.x + (next.x - from.x) * done,
        y: from.y + (next.y - from.y) * done,
      };
    });
  };

  /** Travels to a view, pulling back a little on the way if it is far. */
  const travelTo = (next) => {
    const toZoomView = (v) => {
      const { x, y } = getCentre(v, size);
      return [x, y, size.width / v.k];
    };
    const path = zoom.interpolate()(toZoomView(view), toZoomView(next));
    const duration = clamp(path.duration * 0.6, MIN_TRAVEL_MS, MAX_TRAVEL_MS);
    moveTo(next, duration, (progress) => {
      const [x, y, visibleWidth] = path(easeInOut(progress));
      // Constrains each step, because this path can stray over the map's edge.
      return viewFromCentre({ x, y }, size.width / visibleWidth, size);
    });
  };

  selection.call(zoom);

  const stopObserving = observeSize(element, (nextSize) => {
    stopMoving(); // the resize goes straight to where it was heading
    size = nextSize;
    const { min, max } = getScaleLimits(size);
    zoom.scaleExtent([min, max]);
    if (!chosen) {
      choose(viewFromBox(initialBox, size));
    }
    let next = viewFromCentre(chosen.centre, chosen.k, size);
    if (subject) subject.box = subject.measure();
    // Not if they had panned away from it, or under the ticket, on purpose.
    if (subject?.isKept) {
      const { point, box, margins } = subject;
      next = panInside(point, margins, next, size);
      next = panClearOf(point, box, margins, next, size);
    }
    setView(next);
    draw(); // now, not next frame, so the resized canvas is never blank
  });

  return {
    getState: () => ({ view, size }),
    redraw: draw,

    /** Shows a given world point and scale, as if the visitor had gone there. */
    show(centre, k) {
      stopMoving();
      const next = viewFromCentre(centre, k, size);
      choose(next);
      setView(next);
    },

    /**
     * Travels to a world point, placing it clear of the given screen boxes.
     * The scale stays as it is if it's already between minScale and maxScale.
     */
    visit(point, { minScale, maxScale, obstacles }) {
      const k = clamp(view.k, minScale, maxScale);
      travelTo(findClearView(point, k, size, obstacles));
    },

    /** Travels back to the opening view. */
    reset() {
      travelTo(viewFromBox(initialBox, size));
    },

    /** Pans just enough to bring a world point inside the given margins. */
    reveal(point, margins) {
      const next = panInside(point, margins, view, size);
      if (next !== view) this.show(getCentre(next, size), next.k);
    },

    /** Glides just enough to bring a world point out from under a box. */
    uncover(point, box, margins) {
      const next = panClearOf(point, box, margins, view, size);
      if (next !== view) glideTo(next);
    },

    /** Glides just enough to bring a world point out from under several boxes. */
    bringOut(point, obstacles) {
      const { x, y, k } = view;
      const [left, top] = [point.x * k + x, point.y * k + y];
      // Not if they had already moved it off the screen.
      if (left < 0 || top < 0 || left > size.width || top > size.height) return;
      const next = panIntoOpen(point, view, size, obstacles);
      if (next !== view) glideTo(next);
    },

    /**
     * Uncovers a point, and keeps it in sight through later resizes. measure()
     * gives the box covering the map. isPlaced means visit() has already found
     * it a clear spot. If not, `obstacles` are the other boxes to bring it out
     * from under, just this once. Returns a function that stops this.
     */
    keepInSight(point, measure, margins, { isPlaced = false, obstacles } = {}) {
      const mine = { point, box: measure(), measure, margins, isKept: true };
      subject = mine;
      if (!isPlaced) {
        const next = panClearOf(point, mine.box, margins, view, size);
        const open = panIntoOpen(point, next, size, [mine.box, ...obstacles]);
        if (open !== view) glideTo(open);
      }
      return () => {
        if (subject === mine) subject = null;
      };
    },

    destroy() {
      cancelAnimationFrame(frame);
      stopMoving();
      stopObserving();
      selection.interrupt().on(".zoom", null);
    },
  };
}
