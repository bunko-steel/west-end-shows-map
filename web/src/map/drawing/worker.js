/** Draws the map away from the page, so that drawing never holds it up. */

// Never import anything here that a theme's map style also uses. The build would
// put it in this file, and the style would then import this file to get at it.
// Safari 18 runs it a second time when that happens, and the new copy, with no
// map data, takes over the messages: the map never appeared.
const starting = import("./tileRenderer").then(({ createTileRenderer }) =>
  createTileRenderer()
);

self.onmessage = async ({ data: { id, job, details } }) => {
  try {
    const renderer = await starting;
    if (job === "load") {
      renderer.load(details);
      self.postMessage({ id });
    } else {
      const canvas = await renderer.draw(details);
      const image = canvas.transferToImageBitmap();
      self.postMessage({ id, result: image }, [image]);
    }
  } catch (error) {
    self.postMessage({ id, error: String(error?.stack ?? error) });
  }
};
