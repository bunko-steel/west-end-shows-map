/**
 * Draws tiles, whether it is running in a worker or, in older browsers, in the
 * page itself. It knows nothing about any one theme.
 */

import { loadMapStyle } from "../../theme/mapStyles";
import { makeCanvas } from "./canvas";
import { buildGeometry } from "./geometry";
import { clearTextures } from "./texture";
import { createTile } from "./tile";

const decode = (buffer) => JSON.parse(new TextDecoder().decode(buffer));

export function createTileRenderer() {
  let geometry = null;
  let current = { id: null, style: null };

  return {
    /** Both files, as they came from the server. */
    load({ map, tube }) {
      geometry = buildGeometry(decode(map), decode(tube));
    },

    /** @returns a canvas `size` pixels square */
    async draw({ styleId, k, ratio, column, row, size, isTubeShown }) {
      if (current.id !== styleId) {
        const style = await loadMapStyle(styleId);
        clearTextures();
        current = { id: styleId, style };
      }
      const canvas = makeCanvas(size, size);
      const ctx = canvas.getContext("2d", { alpha: false });
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      current.style.draw(
        createTile({ ctx, geometry, k, ratio, column, row, size, isTubeShown })
      );
      return canvas;
    },
  };
}
