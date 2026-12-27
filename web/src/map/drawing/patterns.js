/**
 * Regular patterns: dots, hatching and grids. Sizes are design pixels. At each
 * level of detail the spacing halves and the old marks keep their places, so
 * zooming in only ever adds more between them.
 */

import { insideArea } from "./areas";

const ROW = Math.sqrt(3) / 2;

export function drawDots(tile, name, { gap, radius, colour }) {
  const { ctx, unit, box } = tile;
  const [step, r] = [gap * unit, radius * unit];
  insideArea(tile, name, () => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    const firstRow = Math.floor((box.minY - r) / (step * ROW));
    const lastRow = Math.ceil((box.maxY + r) / (step * ROW));
    for (let row = firstRow; row <= lastRow; row++) {
      const shift = row / 2; // a triangular grid, which halves exactly
      const first = Math.floor((box.minX - r) / step - shift);
      const last = Math.ceil((box.maxX + r) / step - shift);
      for (let i = first; i <= last; i++) {
        const x = (i + shift) * step;
        const y = row * step * ROW;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, 2 * Math.PI);
      }
    }
    ctx.fill();
  });
}

/** Slanting lines, rising to the right. */
export function drawHatching(tile, name, { gap, width, colour }) {
  const { ctx, unit, box } = tile;
  const step = gap * unit * Math.SQRT2;
  insideArea(tile, name, () => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = tile.metres(width);
    ctx.beginPath();
    const first = Math.floor((box.minX + box.minY) / step);
    const last = Math.ceil((box.maxX + box.maxY) / step);
    for (let i = first; i <= last; i++) {
      ctx.moveTo(i * step - box.minY + 1, box.minY - 1);
      ctx.lineTo(i * step - box.maxY - 1, box.maxY + 1);
    }
    ctx.stroke();
  });
}

/** Squared paper, over everything drawn so far. */
export function drawGrid(tile, { gap, width, colour }) {
  const { ctx, unit, box } = tile;
  const step = gap * unit;
  tile.useMetres();
  ctx.strokeStyle = colour;
  ctx.lineWidth = tile.metres(width);
  ctx.beginPath();
  for (let i = Math.floor(box.minX / step); i * step <= box.maxX + 1; i++) {
    ctx.moveTo(i * step, box.minY - 1);
    ctx.lineTo(i * step, box.maxY + 1);
  }
  for (let i = Math.floor(box.minY / step); i * step <= box.maxY + 1; i++) {
    ctx.moveTo(box.minX - 1, i * step);
    ctx.lineTo(box.maxX + 1, i * step);
  }
  ctx.stroke();
}
