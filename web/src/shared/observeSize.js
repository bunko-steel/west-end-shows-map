/**
 * Calls onChange({ width, height, pixelRatio }) straight away and whenever the
 * element's size or the screen's pixel density changes. Browser zoom and moving
 * to another monitor both change the density. Returns a clean-up function.
 *
 * It takes a callback instead of returning React state because
 * ResizeObserver runs just before the browser paints. Drawing directly from the
 * callback means the map never spends a frame at the old size.
 */
export function observeSize(element, onChange) {
  let densityQuery;

  const report = () => {
    const { clientWidth: width, clientHeight: height } = element;
    if (width === 0 || height === 0) return;
    onChange({ width, height, pixelRatio: window.devicePixelRatio || 1 });
  };

  // A density query only matches one exact value, so make a new one each time.
  const watchDensity = () => {
    densityQuery = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    densityQuery.addEventListener("change", handleDensity, { once: true });
  };
  const handleDensity = () => {
    watchDensity();
    report();
  };

  const observer = new ResizeObserver(report);
  observer.observe(element);
  watchDensity();
  report();

  return () => {
    observer.disconnect();
    densityQuery.removeEventListener("change", handleDensity);
  };
}
