import {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import TypeFilter from "../filter/TypeFilter";
import SearchBox from "../search/SearchBox";
import CurtainTassel from "./CurtainTassel";
import { createDrawerMotion } from "./drawerMotion";
import MapOptions from "./MapOptions";
import { observeVisibleHeight } from "./observeVisibleHeight";
import ThemeSwitcher from "./ThemeSwitcher";
import "./drawer.css";

// Where an open drawer covers most of the map. The same sizes as in the CSS.
const PHONE = "(max-width: 680px), (max-height: 560px)";

/**
 * One layout for every screen: drawer.css moves and resizes it. Keeping the
 * same elements is what lets an open drawer survive a resize or rotation.
 *
 * `search`, `types` and `options` hold the props for SearchBox, TypeFilter and
 * MapOptions.
 * onToggle({ isOpen, coversMap }) is called as soon as it starts to open or
 * close. It covers most of the map on a phone.
 * The ref gives getBoxes(), the space the drawer will cover once it is still.
 */
function ExploreDrawer({ ref, search, types, options, onToggle }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const drawerRef = useRef(null);
  const revealRef = useRef(null);
  const panelRef = useRef(null);
  const barRef = useRef(null);
  const tasselRef = useRef(null);
  const motionRef = useRef(null);

  // Layout effects, so the drawer is right before anything is painted.
  useLayoutEffect(() => {
    const motion = createDrawerMotion(revealRef.current, (distance) =>
      tasselRef.current?.carry(distance)
    );
    motionRef.current = motion;
    // Follows the panel's real height as fonts load or the window changes.
    const observer = new ResizeObserver(() =>
      motion.setFullHeight(panelRef.current.offsetHeight)
    );
    observer.observe(panelRef.current);
    const stopObserving = observeVisibleHeight(drawerRef.current);
    return () => {
      motion.destroy();
      observer.disconnect();
      stopObserving();
    };
  }, []);

  useEffect(() => {
    motionRef.current.setOpen(isOpen);
    onToggle({ isOpen, coversMap: isOpen && matchMedia(PHONE).matches });
  }, [isOpen, onToggle]);

  useImperativeHandle(ref, () => ({
    getBoxes() {
      const { offsetLeft, offsetTop, offsetWidth } = drawerRef.current;
      const panelHeight = isOpen ? panelRef.current.offsetHeight : 0;
      const bottom = offsetTop + panelHeight + barRef.current.offsetHeight;
      const right = offsetLeft + offsetWidth;
      // The rope starts on the bar. Only what hangs below it needs a box.
      const bar = barRef.current.getBoundingClientRect();
      const rope = drawerRef.current
        .querySelector(".tassel")
        .getBoundingClientRect();
      return [
        { left: offsetLeft, top: offsetTop, right, bottom },
        {
          left: right - (bar.right - rope.left),
          top: bottom,
          right,
          bottom: bottom + rope.bottom - bar.bottom,
        },
      ];
    },
  }));

  const handlePullStart = useCallback((time) => {
    motionRef.current.startDrag(time);
    setIsDragging(true);
  }, []);
  const handlePullMove = useCallback(
    (distance, time) => motionRef.current.moveDrag(distance, time),
    []
  );
  const handlePullEnd = useCallback((time) => {
    setIsOpen(motionRef.current.endDrag(time));
    setIsDragging(false);
  }, []);

  const toggle = useCallback(() => setIsOpen((open) => !open), []);

  const close = () => {
    // Closing makes the panel inert, so keep keyboard focus on the bar. A
    // finger doesn't need the focus ring, nor the keyboard that's still open.
    if (panelRef.current.contains(document.activeElement)) {
      barRef.current.focus({ focusVisible: false });
    }
    setIsOpen(false);
  };

  // On a phone, get out of the way so the result can be seen.
  const showMap = () => {
    if (matchMedia(PHONE).matches) close();
  };
  const handleChoose = (place) => {
    showMap();
    search.onChoose(place);
  };
  const handleSurprise = () => {
    showMap();
    options.onSurprise();
  };
  const handleReset = () => {
    showMap();
    options.onReset();
  };

  const handleKeyDown = (event) => {
    if (event.key !== "Escape" || !isOpen) return;
    event.stopPropagation(); // the map would close the ticket as well
    close();
  };

  return (
    <div
      ref={drawerRef}
      className={`drawer ${isDragging ? "is-dragging" : ""}`}
      onKeyDown={handleKeyDown}
    >
      {/* First here so the Tab key goes from the bar into the panel. The CSS
          puts it underneath. The rope is inside it, so they move as one. */}
      <div className="drawer-hem">
        <button
          ref={barRef}
          type="button"
          className="drawer-bar"
          onClick={toggle}
          aria-expanded={isOpen}
          aria-controls="drawer-panel"
        >
          Explore
          <svg className="drawer-arrow" viewBox="0 0 16 10" aria-hidden="true">
            <path d="m2.5 2.5 5.5 5 5.5-5" />
          </svg>
        </button>
        <CurtainTassel
          ref={tasselRef}
          onPullStart={handlePullStart}
          onPullMove={handlePullMove}
          onPullEnd={handlePullEnd}
          onTap={toggle}
        />
      </div>
      <div ref={revealRef} className="drawer-reveal">
        <div
          ref={panelRef}
          id="drawer-panel"
          className="drawer-panel"
          inert={!isOpen}
        >
          <SearchBox {...search} onChoose={handleChoose} />
          <TypeFilter {...types} />
          <MapOptions
            {...options}
            onSurprise={handleSurprise}
            onReset={handleReset}
          />
          <ThemeSwitcher />
        </div>
      </div>
    </div>
  );
}

export default memo(ExploreDrawer);
