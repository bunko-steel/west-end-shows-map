const CRAMPED_HEIGHT = 280;

/**
 * Keeps `--visible-height` on an element up to date: the height left once an
 * on-screen keyboard is open. CSS units such as svh ignore the keyboard.
 * Also sets data-is-cramped when that is very little.
 */
export function observeVisibleHeight(element) {
  const viewport = window.visualViewport;
  const update = () => {
    // Multiplying by the scale leaves out pinch-zooming, which isn't a keyboard.
    const height = Math.round(viewport.height * viewport.scale);
    element.style.setProperty("--visible-height", `${height}px`);
    element.toggleAttribute("data-is-cramped", height < CRAMPED_HEIGHT);
  };
  viewport.addEventListener("resize", update);
  update();
  return () => viewport.removeEventListener("resize", update);
}
