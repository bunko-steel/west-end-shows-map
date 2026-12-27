/**
 * One job for the tile renderer, the same in the worker as in the page. An
 * error says which step went wrong, because what helps depends on it.
 *
 * worker.js imports this, so nothing else in this folder may: see worker.js.
 *
 * @param {Promise<object>} starting - the renderer
 * @param {() => void} onDrawing - from here on, only this tile can be at fault
 */
export async function runJob(starting, { job, details }, onDrawing) {
  let step = "start";
  try {
    const renderer = await starting;
    if (job === "load") {
      step = "data";
      return renderer.load(details);
    }
    step = "style";
    const style = await renderer.getStyle(details.styleId);
    step = "tile";
    onDrawing();
    return renderer.draw(style, details);
  } catch (cause) {
    throw Object.assign(new Error(cause?.message ?? String(cause), { cause }), {
      step,
    });
  }
}
