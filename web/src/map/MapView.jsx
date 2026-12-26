/**
 * The page: a pannable map with the title, drawer and ticket card on top.
 *
 * Two canvases draw the streets and tube lines, and an SVG above them holds
 * everything you can read or select. All three share one camera.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getTheatresWithShows, lastUpdated } from "../shared/theatres";
import DetailCard from "../ticket/DetailCard";
import FunctionsDrawer from "../drawer/FunctionsDrawer";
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
  getTheatresWithShows().map((t) => ({ ...t, ...project(t.lat, t.lng) }))
);
const initialBox = getCoreBox(theatres);
const NO_STATIONS = [];

// Keeps a keyboard-focused theatre clear of the frame, title and drawer.
const FOCUS_MARGINS = { top: 90, right: 90, bottom: 90, left: 90 };

function MapView() {
  const { theme } = useTheme();
  const { status, data, retry } = useMapData();
  const geometry = useMemo(() => data && buildGeometry(data), [data]);

  // Kept after closing, so the card can fade out with its text still in it.
  const [selection, setSelection] = useState({ id: null, isOpen: false });
  const selectedId = selection.isOpen ? selection.id : null;
  const cardTheatre = theatres.find((t) => t.id === selection.id);

  const svgRef = useRef(null);
  const streetsRef = useRef(null);
  const tubeRef = useRef(null);
  const overlayRef = useRef(null);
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
          drawTubeLines(tubeRef.current, scene.geometry, view, size);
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

  const handleSelect = useCallback((id) => setSelection({ id, isOpen: true }), []);

  const handleClose = () => {
    // Closing hides the card, so hand keyboard focus back to its marker.
    if (cardRef.current.contains(document.activeElement)) {
      overlayRef.current.focusTheatre(selection.id);
    }
    setSelection((current) => ({ ...current, isOpen: false }));
  };

  const handleKeyboardFocus = useCallback((theatre) => {
    cameraRef.current.reveal(theatre, FOCUS_MARGINS);
  }, []);

  return (
    <main
      className={`map-view ${selection.isOpen ? "has-open-card" : ""}`}
      onKeyDown={(event) => event.key === "Escape" && handleClose()}
    >
      <div className={`map-base ${geometry ? "is-ready" : ""}`}>
        <canvas ref={streetsRef} />
        <canvas ref={tubeRef} style={{ opacity: theme.opacity.tubeLine }} />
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
          stations={data?.stations ?? NO_STATIONS}
          selectedId={selectedId}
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
        </a>
      </p>
      <h1 className="map-title">THE WEST END</h1>
      <MapStatus status={status} onRetry={retry} />
      <FunctionsDrawer />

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
