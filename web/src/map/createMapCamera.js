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

const GLIDE_MS = 450;
const ease = (t) => 1 - (1 - t) ** 3; // quick at first, then settling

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
  let glideFrame = 0; // 0 when still
  // What a ticket is open for: { point, box, measure, margins, isKept }
  let subject = null;
  const prefersStill = matchMedia("(prefers-reduced-motion: reduce)").matches;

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

  const stopGliding = () => {
    cancelAnimationFrame(glideFrame);
    glideFrame = 0;
  };

  const zoom = d3Zoom()
    .extent(() => [
      [0, 0],
      [size.width, size.height],
    ])
    // d3 applies this to gestures only, not to transforms set from code.
    .constrain((transform) => toTransform(constrainView(transform, size)))
    .on("start", () => {
      if (!isMovedByCode) stopGliding(); // the visitor's gesture wins
    })
    .on("zoom", ({ transform }) => {
      view = constrainView(transform, size);
      if (!isMovedByCode) choose(view);
      // Several pointer events can arrive per frame; draw once.
      if (!frame) frame = requestAnimationFrame(draw);
    });
  if (prefersStill) zoom.duration(0);

  // Every view set from code goes through here, already constrained.
  // d3's sourceEvent can't tell us that: mid-gesture it still holds the gesture.
  const setView = (next) => {
    isMovedByCode = true;
    selection.call(zoom.transform, toTransform(next));
    isMovedByCode = false;
  };

  /** Slides to a view. Between two allowed views, every step is allowed too. */
  const glideTo = (next) => {
    const from = view;
    const start = performance.now();
    const step = (now) => {
      const time = Math.min(Math.max((now - start) / GLIDE_MS, 0), 1);
      const done = prefersStill ? 1 : ease(time);
      setView({
        k: from.k + (next.k - from.k) * done,
        x: from.x + (next.x - from.x) * done,
        y: from.y + (next.y - from.y) * done,
      });
      glideFrame = done < 1 ? requestAnimationFrame(step) : 0;
    };
    step(start);
  };

  selection.call(zoom);

  const stopObserving = observeSize(element, (nextSize) => {
    stopGliding();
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
      stopGliding();
      const next = viewFromCentre(centre, k, size);
      choose(next);
      setView(next);
    },

    /** Pans just enough to bring a world point inside the given margins. */
    reveal(point, margins) {
      const next = panInside(point, margins, view, size);
      if (next !== view) this.show(getCentre(next, size), next.k);
    },

    /** Glides just enough to bring a world point out from under a box. */
    uncover(point, box, margins) {
      const next = panClearOf(point, box, margins, view, size);
      if (next === view) return;
      stopGliding();
      choose(next);
      glideTo(next);
    },

    /**
     * Uncovers a point, and keeps it in sight through later resizes. measure()
     * gives the box covering the map. Returns a function that stops this.
     */
    keepInSight(point, measure, margins) {
      const mine = { point, box: measure(), measure, margins, isKept: true };
      subject = mine;
      this.uncover(point, mine.box, margins);
      return () => {
        if (subject === mine) subject = null;
      };
    },

    destroy() {
      cancelAnimationFrame(frame);
      stopGliding();
      stopObserving();
      selection.interrupt().on(".zoom", null);
    },
  };
}
