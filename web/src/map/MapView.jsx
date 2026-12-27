/**
 * The page: a pannable map with the title, drawer and ticket card on top.
 *
 * A canvas shows the drawn map, and an SVG above it holds everything you can
 * read or select. Both follow one camera.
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
import { useFontReady } from "../theme/fonts";
import { themes } from "../theme/themes";
import { useTheme } from "../theme/useTheme";
import { getCoreBox } from "./camera";
import { createMapCamera } from "./createMapCamera";
import { withIsolation } from "./labelLayout";
import { useMapData } from "./mapData";
import MapOverlay from "./MapOverlay";
import { createMapPainter, getPixelRatio } from "./mapPainter";
import MapStatus from "./MapStatus";
import { project } from "./projection";
import "./map.css";

const theatres = withIsolation(
  listings.map((t) => ({ ...t, ...project(t.lat, t.lng) }))
);
const initialBox = getCoreBox(theatres);
const TITLE = "THE WEST END";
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
const FAILED_THEME_MS = 12000;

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
  const { themeId, theme, failedId, retryTheme, dismissFailure } = useTheme();
  const isTitleReady = useFontReady(theme.displayFont);
  const { status, data, retry } = useMapData();
  const [isDrawn, setIsDrawn] = useState(false);
  const [failedStep, setFailedStep] = useState(null); // of drawing the map
  const [attempt, setAttempt] = useState(0);

  // Kept after closing, so the card can fade out with its text still in it.
  const [selection, setSelection] = useState({ id: null, isOpen: false });
  const selectedId = selection.isOpen ? selection.id : null;
  const cardTheatre = theatres.find((t) => t.id === selection.id);

  const [showTube, setShowTube] = useState(false);
  const [stationId, setStationId] = useState(null); // found by searching
  // The type of production picked out, or null for all. clearedFor names the
  // place that just made the filter clear itself, for a short message.
  const [filter, setFilter] = useState({ type: null, clearedFor: null });
  // The place chosen in the drawer, or null once a marker is selected instead.
  // A new object each time, so choosing the same place again goes back to it.
  const [destination, setDestination] = useState(null);

  const stations = data?.stations ?? NO_STATIONS;
  const places = useMemo(
    () => [...showPlaces, ...theatrePlaces, ...getStationPlaces(stations)],
    [stations]
  );

  const surfaceRef = useRef(null);
  const canvasRef = useRef(null);
  const overlayRef = useRef(null);
  const viewRef = useRef(null);
  const titleRef = useRef(null);
  const noteRef = useRef(null);
  const creditRef = useRef(null);
  const drawerRef = useRef(null);
  const cardRef = useRef(null);
  const cameraRef = useRef(null);
  const painterRef = useRef(null);

  useEffect(() => {
    const painter = createMapPainter(canvasRef.current, {
      onReady: () => setIsDrawn(true),
      onFail: setFailedStep,
    });
    const camera = createMapCamera(surfaceRef.current, {
      initialBox,
      onChange: (view, size) => {
        painter.follow(view, size);
        overlayRef.current.draw(view, size, getPixelRatio(size));
      },
    });
    painterRef.current = painter;
    cameraRef.current = camera;
    // Lets the Playwright checks read and move the map (npm run test:layout)
    if (import.meta.env.MODE === "test") {
      window.__mapCamera = camera;
      window.__mapPainter = painter;
    }
    return () => {
      camera.destroy();
      painter.destroy();
    };
  }, []);

  useEffect(() => {
    painterRef.current.setLook({
      styleId: themeId,
      background: theme.colors.land,
      isTubeShown: showTube,
    });
  }, [themeId, theme, showTube]);

  useEffect(() => {
    if (data) painterRef.current.load(data.files);
  }, [data]);

  /** Starts again whatever failed, or is taking too long. */
  const handleRetry = () => {
    setAttempt((n) => n + 1);
    if (status !== "ready" || failedStep === "data") retry();
    if (failedStep !== "data") painterRef.current.retry();
    else setFailedStep(null);
  };

  useEffect(() => {
    if (!failedId) return;
    const timer = setTimeout(dismissFailure, FAILED_THEME_MS);
    return () => clearTimeout(timer);
  }, [failedId, dismissFailure]);

  /** Everything lying over the map, where it will be once it stops moving. */
  const getObstacles = useCallback(() => {
    const covers = [titleRef, noteRef, creditRef].map((ref) => ref.current);
    if (!cardRef.current.inert) covers.push(cardRef.current);
    const drawer = drawerRef.current?.getBoxes() ?? [];
    return [...covers.map(getLayoutBox), ...drawer];
  }, []);
  const updateChosen = useCallback(() => overlayRef.current.updateChosen(), []);

  // An opening drawer mustn't hide the chosen place. On a phone it covers nearly
  // everything, so there the map stays put.
  const handleDrawerToggle = useCallback(
    ({ isOpen, coversMap }) => {
      updateChosen();
      const chosen = overlayRef.current.getChosen();
      if (!isOpen || coversMap || !chosen) return;
      cameraRef.current.bringOut(chosen, getObstacles());
    },
    [getObstacles, updateChosen]
  );

  // The drawer leaves room for the ticket where they'd otherwise overlap.
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => {
      const height = `${cardRef.current.offsetHeight}px`;
      viewRef.current.style.setProperty("--card-height", height);
      updateChosen();
    });
    observer.observe(cardRef.current);
    return () => observer.disconnect();
  }, [updateChosen]);

  // Runs once the ticket and drawer have changed, so their new sizes are known.
  useLayoutEffect(() => {
    if (!destination) return;
    const isStation = destination.kind === "station";
    cameraRef.current.visit(destination.point, {
      ...(isStation ? STATION_SCALES : THEATRE_SCALES),
      obstacles: getObstacles(),
    });
  }, [destination, getObstacles]);

  // Opening a ticket moves the map if the ticket would hide its theatre.
  useEffect(() => {
    if (!selectedId) return;
    return cameraRef.current.keepInSight(
      theatres.find((t) => t.id === selectedId),
      () => getLayoutBox(cardRef.current),
      FOCUS_MARGINS,
      { isPlaced: destination !== null, obstacles: getObstacles() }
    );
  }, [selectedId, destination, getObstacles]);

  // Again now that the ticket, drawer and message have all changed as well.
  useLayoutEffect(updateChosen, [selection, stationId, filter, updateChosen]);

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
  }, []);

  const search = useMemo(
    () => ({
      shows: filter.type
        ? showPlaces.filter(({ point }) => point.type === filter.type)
        : showPlaces,
      showType: filter.type,
      places,
      hasStations: stations.length > 0,
      onChoose: handleChoose,
    }),
    [filter.type, places, stations, handleChoose]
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
      <div className={`map-base ${isDrawn ? "is-ready" : ""}`}>
        <canvas ref={canvasRef} />
      </div>
      <div
        ref={surfaceRef}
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
          getObstacles={getObstacles}
          themeId={themeId}
        />
      </div>

      <div className="map-frame" />
      <p ref={creditRef} className="map-credit">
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
      <h1
        ref={titleRef}
        className={`map-title ${isTitleReady ? "is-ready" : ""}`}
        data-text={TITLE} // for the glow behind it: see map.css
      >
        {TITLE}
      </h1>
      <MapStatus
        status={
          status === "failed" || failedStep
            ? "failed"
            : isDrawn
              ? "ready"
              : "loading"
        }
        attempt={attempt}
        onRetry={handleRetry}
        failedTheme={themes[failedId]?.label}
        onRetryTheme={retryTheme}
      />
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
        onToggle={handleDrawerToggle}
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
