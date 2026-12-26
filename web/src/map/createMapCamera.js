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
  viewFromBox,
  viewFromCentre,
} from "./camera";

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

  const draw = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    onChange(view, size);
  };

  const zoom = d3Zoom()
    .extent(() => [
      [0, 0],
      [size.width, size.height],
    ])
    // d3 applies this to gestures only, not to transforms set from code.
    .constrain((transform) => toTransform(constrainView(transform, size)))
    .on("zoom", ({ transform }) => {
      view = constrainView(transform, size);
      if (!isMovedByCode) chosen = { centre: getCentre(view, size), k: view.k };
      // Several pointer events can arrive per frame; draw once.
      if (!frame) frame = requestAnimationFrame(draw);
    });
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) zoom.duration(0);

  // Every view set from code goes through here, already constrained.
  // d3's sourceEvent can't tell us that: mid-gesture it still holds the gesture.
  const setView = (next) => {
    isMovedByCode = true;
    selection.call(zoom.transform, toTransform(next));
    isMovedByCode = false;
  };

  selection.call(zoom);

  const stopObserving = observeSize(element, (nextSize) => {
    size = nextSize;
    const { min, max } = getScaleLimits(size);
    zoom.scaleExtent([min, max]);
    if (!chosen) {
      const initial = viewFromBox(initialBox, size);
      chosen = { centre: getCentre(initial, size), k: initial.k };
    }
    setView(viewFromCentre(chosen.centre, chosen.k, size));
    draw(); // now, not next frame, so the resized canvas is never blank
  });

  return {
    getState: () => ({ view, size }),
    redraw: draw,

    /** Shows a given world point and scale, as if the visitor had gone there. */
    show(centre, k) {
      const next = viewFromCentre(centre, k, size);
      chosen = { centre: getCentre(next, size), k: next.k };
      setView(next);
    },

    /** Pans just enough to bring a world point inside the given margins. */
    reveal(point, margins) {
      const left = point.x * view.k + view.x;
      const top = point.y * view.k + view.y;
      const right = size.width - margins.right;
      const bottom = size.height - margins.bottom;
      const dx = Math.max(margins.left - left, Math.min(right - left, 0));
      const dy = Math.max(margins.top - top, Math.min(bottom - top, 0));
      if (dx === 0 && dy === 0) return;
      const moved = { k: view.k, x: view.x + dx, y: view.y + dy };
      this.show(getCentre(moved, size), view.k);
    },

    destroy() {
      cancelAnimationFrame(frame);
      stopObserving();
      selection.interrupt().on(".zoom", null);
    },
  };
}
