/**
 * The page: a pannable map with the title, drawer and ticket card on top.
 *
 * Two canvases draw the streets and tube lines, and an SVG above them holds
 * everything you can read or select. All three share one camera.
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  lastUpdated,
  pickRandomShow,
  theatres as listings,
} from "../shared/theatres";
import DetailCard from "../ticket/DetailCard";
import ExploreDrawer from "../drawer/ExploreDrawer";
import FilterNote from "../filter/FilterNote";
import { countTypes } from "../filter/showTypes";
import {
  getShowPlaces,
  getStationPlaces,
  getTheatrePlaces,
} from "../search/places";
import { useTheme } from "../theme/useTheme";
import { buildGeometry, drawStreets, drawTubeLines } from "./baseMap";
import { getCoreBox } from "./camera";
import { createMapCamera } from "./createMapCamera";
import { withIsolation } from "./labelLayout";
import { useMapData } from "./mapData";
import MapOverlay from "./MapOverlay";
import MapStatus from "./MapStatus";
import { project } from "./projection";
import "./map.css";

const theatres = withIsolation(
  listings.map((t) => ({ ...t, ...project(t.lat, t.lng) }))
);
const initialBox = getCoreBox(theatres);
const NO_STATIONS = [];
const showPlaces = getShowPlaces(theatres);
const theatrePlaces = getTheatrePlaces(theatres);
const showTypes = countTypes(theatres);

// Keeps a keyboard-focused theatre clear of the frame, title and drawer.
const FOCUS_MARGINS = { top: 90, right: 90, bottom: 90, left: 90 };

// How closely to show a place that was searched for, in pixels per metre: near
// enough to tell it from its neighbours, with the streets around it in view.
const THEATRE_SCALES = { minScale: 1.9, maxScale: 3 };
const STATION_SCALES = { minScale: 1.3, maxScale: 2 };

const CLEARED_NOTE_MS = 8000;

/** Where an element comes to rest, ignoring any animation it is part way through. */
function getLayoutBox({ offsetLeft, offsetTop, offsetWidth, offsetHeight }) {
  return {
    left: offsetLeft,
    top: offsetTop,
    right: offsetLeft + offsetWidth,
    bottom: offsetTop + offsetHeight,
  };
}

function MapView() {
  const { theme } = useTheme();
  const { status, data, retry } = useMapData();
  const geometry = useMemo(() => data && buildGeometry(data), [data]);

  // Kept after closing, so the card can fade out with its text still in it.
  const [selection, setSelection] = useState({ id: null, isOpen: false });
  const selectedId = selection.isOpen ? selection.id : null;
  const cardTheatre = theatres.find((t) => t.id === selection.id);

  const [showTube, setShowTube] = useState(true);
  const [stationId, setStationId] = useState(null); // found by searching
  // The type of production picked out, or null for all. clearedFor names the
  // place that just made the filter clear itself, for a short message.
  const [filter, setFilter] = useState({ type: null, clearedFor: null });
  // The place chosen in the drawer, or null once a marker is selected instead.
  // A new object each time, so choosing the same place again goes back to it.
  const [destination, setDestination] = useState(null);

  const allStations = data?.stations ?? NO_STATIONS;
  const stations = showTube ? allStations : NO_STATIONS;
  const places = useMemo(
    () => [...showPlaces, ...theatrePlaces, ...getStationPlaces(allStations)],
    [allStations]
  );

  const svgRef = useRef(null);
  const streetsRef = useRef(null);
  const tubeRef = useRef(null);
  const overlayRef = useRef(null);
  const viewRef = useRef(null);
  const titleRef = useRef(null);
  const noteRef = useRef(null);
  const drawerRef = useRef(null);
  const cardRef = useRef(null);
  const cameraRef = useRef(null);
  const sceneRef = useRef({ geometry: null, theme });

  useEffect(() => {
    const camera = createMapCamera(svgRef.current, {
      initialBox,
      onChange: (view, size) => {
        const scene = sceneRef.current;
        if (scene.geometry) {
          drawStreets(
            streetsRef.current,
            scene.geometry,
            scene.theme,
            view,
            size
          );
          drawTubeLines(
            tubeRef.current,
            scene.geometry,
            scene.theme,
            view,
            size
          );
        }
        overlayRef.current.draw(view);
      },
    });
    cameraRef.current = camera;
    // Lets the Playwright checks read and move the camera (npm run test:layout)
    if (import.meta.env.MODE === "test") window.__mapCamera = camera;
    return () => camera.destroy();
  }, []);

  useEffect(() => {
    sceneRef.current = { geometry, theme };
    cameraRef.current.redraw();
  }, [geometry, theme]);

  // The drawer leaves room for the ticket where they'd otherwise overlap.
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => {
      const height = `${cardRef.current.offsetHeight}px`;
      viewRef.current.style.setProperty("--card-height", height);
    });
    observer.observe(cardRef.current);
    return () => observer.disconnect();
  }, []);

  // Runs once the ticket and drawer have changed, so their new sizes are known.
  useLayoutEffect(() => {
    if (!destination) return;
    const isStation = destination.kind === "station";
    const obstacles = [
      getLayoutBox(titleRef.current),
      getLayoutBox(noteRef.current),
      ...drawerRef.current.getBoxes(),
    ];
    if (!isStation) obstacles.push(getLayoutBox(cardRef.current));
    cameraRef.current.visit(destination.point, {
      ...(isStation ? STATION_SCALES : THEATRE_SCALES),
      obstacles,
    });
  }, [destination]);

  // Opening a ticket moves the map if the ticket would hide its theatre.
  useEffect(() => {
    if (!selectedId) return;
    return cameraRef.current.keepInSight(
      theatres.find((t) => t.id === selectedId),
      () => getLayoutBox(cardRef.current),
      FOCUS_MARGINS,
      { isPlaced: destination !== null }
    );
  }, [selectedId, destination]);

  useEffect(() => {
    if (!filter.clearedFor) return;
    const hide = () => setFilter((f) => ({ ...f, clearedFor: null }));
    const timer = setTimeout(hide, CLEARED_NOTE_MS);
    return () => clearTimeout(timer);
  }, [filter]);

  const handleSelect = useCallback((id) => {
    setSelection({ id, isOpen: true });
    setStationId(null);
    setDestination(null);
  }, []);

  const handleChoose = useCallback(
    (place) => {
      if (place.kind === "station") {
        setSelection((current) => ({ ...current, isOpen: false }));
        setStationId(place.id);
        setShowTube(true); // it may have been turned off
      } else {
        handleSelect(place.id);
        // Don't lead to a theatre that the filter has faded.
        if (filter.type && place.point.type !== filter.type) {
          setFilter({ type: null, clearedFor: place.title });
        }
      }
      setDestination({ ...place });
    },
    [filter.type, handleSelect]
  );

  const handleFilter = useCallback(
    (type) => {
      setFilter({ type, clearedFor: null });
      // A ticket for a theatre that has just faded would be confusing.
      if (type && cardTheatre?.type !== type) {
        setSelection((current) => ({ ...current, isOpen: false }));
      }
    },
    [cardTheatre]
  );

  const lastSurpriseRef = useRef(null);
  const handleSurprise = useCallback(() => {
    const theatre = pickRandomShow(theatres, {
      type: filter.type,
      lastId: lastSurpriseRef.current,
      openId: selectedId,
    });
    lastSurpriseRef.current = theatre.id;
    handleChoose({ kind: "show", id: theatre.id, point: theatre });
  }, [filter.type, handleChoose, selectedId]);

  const handleReset = useCallback(() => cameraRef.current.reset(), []);

  const handleToggleTube = useCallback(() => {
    setShowTube((isShown) => !isShown);
    setStationId(null);
  }, []);

  const search = useMemo(
    () => ({
      shows: filter.type
        ? showPlaces.filter(({ point }) => point.type === filter.type)
        : showPlaces,
      showType: filter.type,
      places,
      hasStations: allStations.length > 0,
      onChoose: handleChoose,
    }),
    [filter.type, places, allStations, handleChoose]
  );
  const types = useMemo(
    () => ({
      types: showTypes,
      total: showPlaces.length,
      chosen: filter.type,
      onChange: handleFilter,
    }),
    [filter.type, handleFilter]
  );
  const options = useMemo(
    () => ({
      showTube,
      onToggleTube: handleToggleTube,
      onSurprise: handleSurprise,
      onReset: handleReset,
    }),
    [showTube, handleToggleTube, handleSurprise, handleReset]
  );

  const handleClose = () => {
    // Closing hides the card, so hand keyboard focus back to its marker.
    if (cardRef.current.contains(document.activeElement)) {
      overlayRef.current.focusTheatre(selection.id);
    }
    setSelection((current) => ({ ...current, isOpen: false }));
    setStationId(null);
  };

  const handleKeyboardFocus = useCallback((theatre) => {
    const camera = cameraRef.current;
    camera.reveal(theatre, FOCUS_MARGINS);
    const card = cardRef.current;
    if (!card.inert) camera.uncover(theatre, getLayoutBox(card), FOCUS_MARGINS);
  }, []);

  return (
    <main
      ref={viewRef}
      className={`map-view ${selection.isOpen ? "has-open-card" : ""}`}
      onKeyDown={(event) => event.key === "Escape" && handleClose()}
    >
      <div className={`map-base ${geometry ? "is-ready" : ""}`}>
        <canvas ref={streetsRef} />
        <canvas ref={tubeRef} style={{ opacity: showTube ? 1 : 0 }} />
      </div>
      <svg
        ref={svgRef}
        className="map-overlay"
        role="group"
        aria-label="Map of West End theatres"
        onClick={handleClose}
      >
        <MapOverlay
          ref={overlayRef}
          theatres={theatres}
          stations={stations}
          selectedId={selectedId}
          highlightedId={stationId}
          shownType={filter.type}
          onSelect={handleSelect}
          onKeyboardFocus={handleKeyboardFocus}
        />
      </svg>

      <div className="map-frame" />
      <p className="map-credit">
        Map data ©{" "}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          OpenStreetMap
        </a>{" "}
        · <a href="/credits.html">Photo credits</a>
      </p>
      <h1 ref={titleRef} className="map-title">
        THE WEST END
      </h1>
      <MapStatus status={status} onRetry={retry} />
      <FilterNote
        ref={noteRef}
        chosen={filter.type}
        clearedFor={filter.clearedFor}
        onClear={() => handleFilter(null)}
      />
      <ExploreDrawer
        ref={drawerRef}
        search={search}
        types={types}
        options={options}
      />
      {/* The ticket announces itself. A station has only its mark on the map. */}
      <p className="visually-hidden" role="status">
        {stationId &&
          `The map now shows ${destination.title} tube station, ${destination.detail}.`}
      </p>

      <section
        ref={cardRef}
        className="map-card"
        aria-label="Theatre details"
        aria-live="polite"
        inert={!selection.isOpen}
      >
        {cardTheatre && (
          <DetailCard
            theatre={cardTheatre}
            onClose={handleClose}
            lastUpdated={lastUpdated}
          />
        )}
      </section>
    </main>
  );
}

export default MapView;
