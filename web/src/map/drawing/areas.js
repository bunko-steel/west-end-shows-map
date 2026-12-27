/** Tools for parks and water: fills, outlines, soft edges, shadows, bands. */

import { makeCanvas } from "./canvas";

export function fillLand(tile, colour) {
  tile.usePixels();
  tile.ctx.fillStyle = colour;
  tile.ctx.fillRect(0, 0, tile.size, tile.size);
}

// "nonzero" merges parks that overlap. "evenodd" would leave holes.
export function fillArea(tile, name, colour) {
  tile.useMetres();
  tile.ctx.fillStyle = colour;
  tile.ctx.fill(tile.area(name).fill, "nonzero");
}

/** Whatever draw() does shows only inside the parks or water. */
export function insideArea(tile, name, draw) {
  const { ctx } = tile;
  const { shapes, fill } = tile.area(name);
  if (shapes.length === 0) return;
  ctx.save();
  tile.useMetres();
  ctx.clip(fill, "nonzero");
  draw();
  ctx.restore();
}

export function outlineArea(tile, name, { width, colour }) {
  const { ctx } = tile;
  tile.useMetres();
  ctx.lineWidth = tile.grown(width);
  ctx.strokeStyle = colour;
  ctx.stroke(tile.area(name).bank);
}

/** Colour that gathers towards the edge, like a drying wash of paint. */
export function softenEdge(tile, name, { reach, colour, strength, steps = 9 }) {
  const { ctx } = tile;
  insideArea(tile, name, () => {
    ctx.strokeStyle = colour;
    // Many faint strokes on top of each other add up to `strength`.
    ctx.globalAlpha = 1 - (1 - strength) ** (1 / steps);
    for (const { bank, limit } of limitReach(tile, name, reach)) {
      for (let i = steps; i > 0; i--) {
        ctx.lineWidth = 2 * reach * limit * (i / steps) ** 1.4;
        ctx.stroke(bank);
      }
    }
  });
}

/**
 * Narrow water and small ponds have no room for full-size bands, so theirs
 * shrink to fit. `reach` is in design pixels. The lengths returned are metres.
 */
function limitReach(tile, name, reach) {
  const full = tile.grown(1);
  return tile.area(name).shapes.map(({ bank, halfWidth }) => ({
    bank,
    limit: Math.min(full, (0.72 * halfWidth) / reach),
  }));
}

/**
 * Bands of colour following the banks, listed from the widest to the narrowest.
 * @param {{reach: number, colour: string, shadow?: object}[]} bands
 */
export function drawBands(tile, name, bands) {
  const { ctx } = tile;
  const banks = limitReach(tile, name, bands[0].reach);
  insideArea(tile, name, () => {
    for (const { reach, colour, shadow } of bands) {
      ctx.strokeStyle = colour;
      if (shadow) setShadow(tile, shadow);
      for (const { bank, limit } of banks) {
        ctx.lineWidth = 2 * reach * limit;
        ctx.stroke(bank);
      }
    }
  });
}

/**
 * Fine lines at even distances from the bank, as on an engraved chart.
 * @param {string[]} colours - one for each line, starting from the bank
 */
export function drawContours(tile, name, { gap, width, colours, water }) {
  const bands = colours
    .flatMap((colour, i) => [
      { reach: (i + 1) * gap + width / 2, colour },
      { reach: (i + 1) * gap - width / 2, colour: water },
    ])
    .sort((a, b) => b.reach - a.reach);
  drawBands(tile, name, bands);
}

/** Shadows whatever is drawn next, until ctx.restore(). */
export function setShadow({ ctx, ratio }, { colour, blur, x = 0, y = 0 }) {
  // Shadows ignore the canvas transform, so these are real pixels.
  ctx.shadowColor = colour;
  ctx.shadowBlur = blur * ratio;
  ctx.shadowOffsetX = x * ratio;
  ctx.shadowOffsetY = y * ratio;
}

const FAR = 20000; // px, to keep a shape out of the picture but not its shadow

/** A shadow falling onto an area from its rim, so that it looks cut out. */
export function shadeInside(tile, name, shadow) {
  const { ctx, ratio, size } = tile;
  if (tile.area(name).shapes.length === 0) return;
  // The paper around the area, with some of the next tiles for their shadows
  const padding = Math.ceil(2 * shadow.blur * ratio) + 12;
  const rim = makeCanvas(size + 2 * padding, size + 2 * padding);
  const rimCtx = rim.getContext("2d");
  rimCtx.fillRect(0, 0, rim.width, rim.height);
  rimCtx.globalCompositeOperation = "destination-out";
  tile.useMetres(rimCtx, padding);
  rimCtx.fill(tile.area(name).fill, "nonzero");
  insideArea(tile, name, () => {
    tile.usePixels();
    setShadow(tile, shadow);
    ctx.shadowOffsetX += FAR;
    ctx.drawImage(rim, -padding - FAR, -padding);
  });
}
