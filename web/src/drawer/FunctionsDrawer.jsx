import { useCallback, useLayoutEffect, useRef, useState } from "react";
import ThemeSwitcher from "./ThemeSwitcher";
import CurtainTassel from "./CurtainTassel";
import "./drawer.css";

// How far you need to pull, in pixels, before letting go opens or closes the
// drawer instead of springing back. A distance, not a share of the panel, so
// the rope feels the same however much is inside.
const PULL_DISTANCE = 40;

/**
 * One layout for every screen: drawer.css moves and resizes it. Keeping the
 * same elements is what lets an open drawer survive a resize or rotation.
 */
function FunctionsDrawer() {
  const [isOpen, setIsOpen] = useState(false);
  const [panelHeight, setPanelHeight] = useState(0);
  // null when not dragging. While dragging, the panel's current height in px
  const [dragHeight, setDragHeight] = useState(null);
  const panelRef = useRef(null);

  // Follows the panel's real height as fonts load or the window changes.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const observer = new ResizeObserver(() =>
      setPanelHeight(panel.offsetHeight)
    );
    observer.observe(panel);
    return () => observer.disconnect();
  }, []);

  const isDragging = dragHeight !== null;
  const height = Math.min(
    isDragging ? dragHeight : isOpen ? panelHeight : 0,
    panelHeight
  );

  // CurtainTassel owns the pointer handling. The latest values are read from
  // this ref, so the callbacks stay the same and the tassel doesn't re-render.
  const latestRef = useRef({});
  useLayoutEffect(() => {
    latestRef.current = { height, panelHeight };
  });

  const handlePullStart = useCallback(
    () => setDragHeight(latestRef.current.height),
    []
  );
  const handlePullMove = useCallback((distance) => {
    const { height, panelHeight } = latestRef.current;
    const next = Math.min(Math.max(height + distance, 0), panelHeight);
    // Saved now, not after rendering: a fast flick can end before React renders.
    latestRef.current.height = next;
    setDragHeight(next);
  }, []);
  const handlePullEnd = useCallback(() => {
    const { height, panelHeight } = latestRef.current;
    setIsOpen((wasOpen) =>
      wasOpen ? panelHeight - height < PULL_DISTANCE : height > PULL_DISTANCE
    );
    setDragHeight(null);
  }, []);

  return (
    <div className={`drawer ${isDragging ? "is-dragging" : ""}`}>
      <div className="drawer-box">
        <div className="drawer-reveal" style={{ height }}>
          <div ref={panelRef} id="drawer-panel" inert={!isOpen}>
            <ThemeSwitcher />
          </div>
        </div>
        <button
          type="button"
          className="drawer-bar"
          onClick={() => setIsOpen((open) => !open)}
          aria-expanded={isOpen}
          aria-controls="drawer-panel"
        >
          Functions
        </button>
      </div>
      <div
        className="drawer-tassel"
        style={{ transform: `translateY(${height}px)` }}
      >
        <CurtainTassel
          onPullStart={handlePullStart}
          onPullMove={handlePullMove}
          onPullEnd={handlePullEnd}
        />
      </div>
    </div>
  );
}

export default FunctionsDrawer;
