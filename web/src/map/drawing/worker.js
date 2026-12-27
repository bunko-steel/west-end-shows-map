/** Draws the map away from the page, so that drawing never holds it up. */

import { createTileRenderer } from "./tileRenderer";

const renderer = createTileRenderer();

self.onmessage = async ({ data: { id, job, details } }) => {
  try {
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
