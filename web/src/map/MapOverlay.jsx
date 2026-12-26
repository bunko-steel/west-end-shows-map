/**
 * The SVG layer: stations, labels and selectable theatres.
 *
 * React creates the elements. Their positions are set directly on the DOM by
 * draw(), because they change on every frame of a drag or zoom.
 */

import { memo, useImperativeHandle, useLayoutEffect, useRef } from "react";
import { MARKER_SIZE, isFilteredOut, layoutOverlay } from "./labelLayout";
import "./overlay.css";

const HALF_MARKER = MARKER_SIZE / 2;
const toDegrees = (radians) => (radians * 180) / Math.PI;

function describe(theatre) {
  const { name, showName, status } = theatre;
  return `${name}, ${showName ?? status ?? "no show listed"}`;
}

function MapOverlay({
  ref,
  theatres,
  stations,
  selectedId,
  highlightedId,
  shownType,
  onSelect,
  onKeyboardFocus,
}) {
  const panRef = useRef(null);
  const elementsRef = useRef(new Map()); // theatre or station id -> its <g>
  const layoutRef = useRef({ k: null, isStale: true, previousSpots: new Map() });
  const viewRef = useRef(null);

  const register = (id) => (element) => {
    const elements = elementsRef.current;
    elements.set(id, element);
    return () => elements.delete(id);
  };

  const applyLayout = (k) => {
    const elements = elementsRef.current;
    const measure = (item) => ({
      ...item,
      labelWidth: elements
        .get(item.id)
        .querySelector("text")
        .getComputedTextLength(),
    });
    const layout = layoutRef.current;
    if (layout.isStale) {
      layout.theatres = theatres.map(measure);
      layout.stations = stations.map(measure);
      layout.isStale = false;
    }

    const { markers, labels } = layoutOverlay({
      theatres: layout.theatres,
      stations: layout.stations,
      k,
      selectedId,
      highlightedId,
      shownType,
      previousSpots: layout.previousSpots,
    });

    for (const { id, x, y, tapRadius } of markers) {
      const element = elements.get(id);
      const label = labels.get(id);
      const text = element.querySelector("text");
      element.setAttribute("transform", `translate(${x} ${y})`);
      element.querySelector(".theatre-tap").setAttribute("r", tapRadius);
      element.classList.toggle("is-unlabelled", !label);
      if (label) {
        text.setAttribute("x", label.x - x);
        text.setAttribute("y", label.y - y);
      }
    }
    for (const { id, x, y } of layout.stations) {
      const element = elements.get(id);
      const label = labels.get(id);
      element.setAttribute("transform", `translate(${x * k} ${y * k})`);
      element.classList.toggle("is-unlabelled", !label);
      if (label) {
        element
          .querySelector("text")
          .setAttribute(
            "transform",
            `translate(${label.x - x * k} ${label.y - y * k}) ` +
              `rotate(${toDegrees(label.angle)})`
          );
      }
    }
    layout.k = k;
  };

  const draw = (view) => {
    viewRef.current = view;
    panRef.current.setAttribute("transform", `translate(${view.x} ${view.y})`);
    const layout = layoutRef.current;
    if (layout.isStale || layout.k !== view.k) applyLayout(view.k);
  };

  useImperativeHandle(ref, () => ({
    draw,
    focusTheatre: (id) => elementsRef.current.get(id)?.focus(),
  }));

  // New stations, a new selection or a filter change which labels fit.
  useLayoutEffect(() => {
    layoutRef.current.isStale = true;
    if (viewRef.current) draw(viewRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- draw is remade each render
  }, [theatres, stations, selectedId, highlightedId, shownType]);

  // Label widths are only right once the web fonts have arrived.
  useLayoutEffect(() => {
    const remeasure = () => {
      layoutRef.current.isStale = true;
      if (viewRef.current) draw(viewRef.current);
    };
    document.fonts.addEventListener("loadingdone", remeasure);
    return () => document.fonts.removeEventListener("loadingdone", remeasure);
  });

  const handleKeyDown = (event, id) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault(); // Space would otherwise try to scroll the page
    onSelect(id);
  };

  // SVG paints in order, so the highlighted station goes last to be on top.
  const paintOrder = highlightedId
    ? [...stations].sort(
        (a, b) => (a.id === highlightedId) - (b.id === highlightedId)
      )
    : stations;

  return (
    <g ref={panRef}>
      <g aria-hidden="true">
        {paintOrder.map((station) => (
          <g
            key={station.id}
            ref={register(station.id)}
            className="station"
            data-highlighted={station.id === highlightedId || undefined}
          >
            <circle className="station-ring" r="14" />
            <circle className="station-dot" r="4" />
            <text>{station.name}</text>
          </g>
        ))}
      </g>
      {theatres.map((theatre) => {
        const isFaded = isFilteredOut(theatre, shownType);
        return (
          <g
            key={theatre.id}
            ref={register(theatre.id)}
            className="theatre"
            data-faded={isFaded || undefined}
            role="button"
            tabIndex={isFaded ? -1 : 0}
            aria-hidden={isFaded || undefined}
            aria-label={describe(theatre)}
            aria-pressed={theatre.id === selectedId}
            onClick={(event) => {
              event.stopPropagation(); // the map's own click closes the card
              onSelect(theatre.id);
            }}
            onKeyDown={(event) => handleKeyDown(event, theatre.id)}
            onFocus={(event) => {
              if (event.currentTarget.matches(":focus-visible")) {
                onKeyboardFocus(theatre);
              }
            }}
          >
          <circle className="theatre-tap" />
            <circle className="theatre-ring" r="14" />
            <rect
              className="theatre-marker"
              x={-HALF_MARKER}
              y={-HALF_MARKER}
              width={MARKER_SIZE}
              height={MARKER_SIZE}
            />
            <text>{theatre.name}</text>
          </g>
        );
      })}
    </g>
  );
}

export default memo(MapOverlay);
