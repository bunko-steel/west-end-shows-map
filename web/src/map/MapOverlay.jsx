/**
 * The layer above the drawn map: stations, names and selectable theatres.
 *
 * React creates the elements. Their positions are set directly on the DOM by
 * draw(), because they change on every frame of a drag or zoom. Panning moves
 * the whole layer at once, so the browser doesn't have to redraw it.
 */

import { memo, useImperativeHandle, useLayoutEffect, useRef } from "react";
import { drawChosen, measureLabel } from "./chosenLabel";
import ChosenPlace from "./ChosenPlace";
import { getSlide, pickSpot } from "./chosenSpot";
import {
  THEATRE_LINE_HEIGHT,
  isFilteredOut,
  layoutOverlay,
} from "./labelLayout";
import { fitLabel, snapMiddle } from "./labelText";
import TheatreIcon from "./TheatreIcon";
import "./overlay.css";

const TAG_PADDING = { x: 8, y: 7 }; // px around a name shown on hover
const SCREEN_MARGIN = 8;

function describe(theatre) {
  const { name, showName, status } = theatre;
  return `${name}, ${showName ?? status ?? "no show listed"}`;
}

/** The map is full of theatres, so their names there can do without the word. */
const getMapName = (name) => name.replace(/ Theatre$/, "");

const LONGEST_LINE = 16; // letters

/** Splits a long name in two, as evenly as its words allow. */
function getNameLines(name) {
  const words = getMapName(name).split(" ");
  const splits = words.map((_, i) => [
    words.slice(0, i).join(" "),
    words.slice(i).join(" "),
  ]);
  if (splits[0][1].length <= LONGEST_LINE) return [splits[0][1]];
  const longer = ([a, b]) => Math.max(a.length, b.length);
  return splits.sort((a, b) => longer(a) - longer(b))[0];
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
  getObstacles,
  themeId,
}) {
  const svgRef = useRef(null);
  const linesRef = useRef(null);
  const spotsRef = useRef(null);
  const tagRef = useRef(null);
  const chosenRef = useRef(null);
  const elementsRef = useRef(new Map()); // theatre or station id -> its <g>
  const layoutRef = useRef({ k: null, isStale: true, previousSpots: new Map() });
  const viewRef = useRef(null); // { view, size, pixelRatio }
  const pointedRef = useRef({ hovered: null, focused: null }); // theatre ids

  // One place at a time is picked out: a theatre, or a station searched for.
  const chosenId = selectedId ?? highlightedId;
  const chosen =
    theatres.find((t) => t.id === chosenId) ??
    stations.find((s) => s.id === chosenId);

  const register = (id) => (element) => {
    const elements = elementsRef.current;
    elements.set(id, element);
    return () => elements.delete(id);
  };

  /** Names the theatre being pointed at, if its name didn't fit on the map. */
  const updateTag = () => {
    const { hovered, focused } = pointedRef.current;
    const { labels, markers, iconScale } = layoutRef.current;
    const id = [hovered, focused].find(
      (id) => id && id !== selectedId && !labels?.has(id)
    );
    const tag = tagRef.current;
    tag.toggleAttribute("data-shown", Boolean(id));
    if (!id) return;
    const { x, y } = markers.find((marker) => marker.id === id);
    const text = tag.querySelector("text");
    text.textContent = getMapName(theatres.find((t) => t.id === id).name);
    const { width, height } = fitLabel(text, TAG_PADDING);
    const { view, size } = viewRef.current;
    const above = y - 14 * iconScale - height;
    const top = above + view.y > SCREEN_MARGIN ? above : y + 14 * iconScale;
    const least = SCREEN_MARGIN - view.x;
    const most = size.width - SCREEN_MARGIN - width - view.x;
    const left = Math.max(least, Math.min(x - width / 2, most));
    const middle = [
      snapMiddle(left + width / 2, width),
      snapMiddle(top + height / 2, height),
    ];
    tag.setAttribute("transform", `translate(${middle.join(" ")})`);
    const rect = tag.querySelector("rect");
    rect.setAttribute("x", -width / 2);
    rect.setAttribute("y", -height / 2);
    rect.setAttribute("width", width);
    rect.setAttribute("height", height);
  };

  const point = (kind, id) => {
    pointedRef.current[kind] = id;
    updateTag();
  };

  /** Which side of the chosen place its label goes, in the current view. */
  const pickSide = ({ spots }) => {
    const layout = layoutRef.current;
    const { view, size } = viewRef.current;
    const side = layout.sideOf === chosenId ? layout.side : null;
    const spot = pickSpot(spots, view, size, getObstacles(), side);
    Object.assign(layout, { sideOf: chosenId, side: spot.side });
    return spot;
  };

  const placeChosen = (spot) => {
    const layout = layoutRef.current;
    const { view, size } = viewRef.current;
    const slide = getSlide(spot, view, size);
    if (layout.drawn?.spot === spot && layout.drawn.slide === slide) return;
    drawChosen(chosenRef.current, layout.chosenPlace, spot, slide);
    layout.drawn = { spot, slide };
  };

  /** After the map or something over it moved: the label may need to as well. */
  const updateChosen = () => {
    const { chosenPlace, side, k } = layoutRef.current;
    if (!chosenPlace || !viewRef.current) return;
    const spot = pickSide(chosenPlace);
    // On another side it covers different names, so they are placed again.
    if (spot.side === side) placeChosen(spot);
    else applyLayout(k);
  };

  const applyLayout = (k) => {
    const elements = elementsRef.current;
    const measure = (item) => {
      const lines = elements.get(item.id).querySelectorAll("text, tspan");
      const widths = [...lines].map((line) => line.getComputedTextLength());
      // A <text> with lines in it measures them end to end: skip it.
      const labelWidth = Math.max(...(widths.length > 1 ? widths.slice(1) : widths));
      return { ...item, labelWidth };
    };
    const layout = layoutRef.current;
    if (layout.isStale) {
      layout.theatres = theatres.map((theatre) => ({
        ...measure(theatre),
        nameLines: getNameLines(theatre.name),
      }));
      layout.stations = stations.map(measure);
      layout.chosen = chosen
        ? { id: chosen.id, ...measureLabel(chosenRef.current) }
        : null;
      layout.isStale = false;
    }

    const { markers, labels, iconScale, chosenPlace } = layoutOverlay({
      theatres: layout.theatres,
      stations: layout.stations,
      k,
      chosen: layout.chosen,
      pickSpot: pickSide,
      shownType,
      previousSpots: layout.previousSpots,
    });
    Object.assign(layout, { k, markers, labels, iconScale, chosenPlace });
    if (chosenPlace) {
      placeChosen(chosenPlace.spots.find((spot) => spot.side === layout.side));
    }

    const placeName = (element, id, x, y) => {
      const label = labels.get(id);
      element.classList.toggle("is-unlabelled", !label);
      if (!label) return;
      const text = element.querySelector("text");
      text.setAttribute(
        "transform",
        `translate(${label.x - x} ${label.y - y})`
      );
    };
    let lines = "";
    let spots = "";
    markers.forEach(({ id, x, y, tapRadius, trueSpot }, i) => {
      const element = elements.get(id);
      element.setAttribute("transform", `translate(${x} ${y})`);
      element.querySelector(".theatre-tap").setAttribute("r", tapRadius);
      element
        .querySelector(".theatre-size")
        .setAttribute("transform", `scale(${iconScale})`);
      placeName(element, id, x, y);
      if (trueSpot && !isFilteredOut(theatres[i], shownType)) {
        lines += `M${x} ${y}L${trueSpot.x} ${trueSpot.y}`;
        spots += `M${trueSpot.x} ${trueSpot.y}h.01`;
      }
    });
    linesRef.current.setAttribute("d", lines);
    spotsRef.current.setAttribute("d", spots);
    for (const { id, x, y } of layout.stations) {
      const element = elements.get(id);
      element.setAttribute("transform", `translate(${x * k} ${y * k})`);
      placeName(element, id, x * k, y * k);
    }
    updateTag();
  };

  const draw = (view, size, pixelRatio) => {
    const last = viewRef.current;
    const isResized =
      last?.size.width !== size.width ||
      last.size.height !== size.height ||
      last.pixelRatio !== pixelRatio;
    // Text may be another size now, so everything is measured again.
    if (isResized) layoutRef.current.isStale = true;
    viewRef.current = { view, size, pixelRatio };
    // On whole pixels, exactly where mapPainter.js puts the map underneath
    const snap = (value) => Math.round(value * pixelRatio) / pixelRatio;
    svgRef.current.style.transform = `translate(${snap(view.x)}px, ${snap(view.y)}px)`;
    const layout = layoutRef.current;
    if (layout.isStale || layout.k !== view.k) applyLayout(view.k);
    else updateChosen();
  };

  const redraw = () => {
    layoutRef.current.isStale = true;
    if (!viewRef.current) return;
    const { view, size, pixelRatio } = viewRef.current;
    draw(view, size, pixelRatio);
  };

  useImperativeHandle(ref, () => ({
    draw,
    updateChosen,
    getChosen: () => chosen ?? null,
    focusTheatre: (id) => elementsRef.current.get(id)?.focus(),
  }));

  // New stations, a new selection or a filter change which names fit, and a
  // theme could change the size of its text.
  useLayoutEffect(() => {
    redraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- redraw is remade each render
  }, [theatres, stations, selectedId, highlightedId, shownType, themeId]);

  // Name widths are only right once the web fonts have arrived.
  useLayoutEffect(() => {
    document.fonts.addEventListener("loadingdone", redraw);
    return () => document.fonts.removeEventListener("loadingdone", redraw);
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
    <svg ref={svgRef} className="map-marks" width="1" height="1">
      <defs>
        <linearGradient id="stage-beam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="beam-far" />
          <stop offset="0.55" className="beam-middle" />
          <stop offset="1" className="beam-near" />
        </linearGradient>
        <radialGradient id="icon-glow">
          <stop offset="0.3" className="glow-near" />
          <stop offset="0.65" className="glow-middle" />
          <stop offset="1" className="glow-far" />
        </radialGradient>
      </defs>
      <g aria-hidden="true">
        {paintOrder.map((station) => (
          <g
            key={station.id}
            ref={register(station.id)}
            className="station"
            data-highlighted={station.id === highlightedId || undefined}
          >
            <circle className="station-dot" r="3.4" />
            <text>{station.name}</text>
          </g>
        ))}
        {/* From theatres that had to move aside to where they really are */}
        <path ref={linesRef} className="true-spot-lines" />
        <path ref={spotsRef} className="true-spots" />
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
            onPointerEnter={(event) => {
              if (event.pointerType === "mouse") point("hovered", theatre.id);
            }}
            onPointerLeave={() => point("hovered", null)}
            onFocus={(event) => {
              if (!event.currentTarget.matches(":focus-visible")) return;
              point("focused", theatre.id);
              onKeyboardFocus(theatre);
            }}
            onBlur={() => point("focused", null)}
          >
            <circle className="theatre-tap" />
            <g className="theatre-size">
              {/* A spotlight from above, for the themes that have one */}
              <path className="stage-beam" d="M-4-62H4L18 8.5H-18Z" />
              <ellipse className="stage-pool" cy="8.5" rx="19" ry="6.4" />
              <g className="theatre-marker">
                <TheatreIcon />
              </g>
            </g>
            <text>
              {getNameLines(theatre.name).map((line, i, { length }) => (
                <tspan
                  key={line}
                  x="0"
                  y={(i - (length - 1) / 2) * THEATRE_LINE_HEIGHT}
                >
                  {line}
                </tspan>
              ))}
            </text>
          </g>
        );
      })}
      <g ref={tagRef} className="theatre-tag" aria-hidden="true">
        <rect rx="4" />
        <text />
      </g>
      {chosen && (
        <ChosenPlace
          ref={chosenRef}
          id={chosen.id}
          lines={getNameLines(chosen.name)}
          isTheatre={chosen.id === selectedId}
        />
      )}
    </svg>
  );
}

export default memo(MapOverlay);
