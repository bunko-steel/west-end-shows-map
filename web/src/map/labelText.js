/**
 * Puts a name in the middle of a solid label, going by the letters you can see.
 *
 * The browser can only centre a font's own text box. In a slanted font that has
 * uneven space at the sides, and more above the capitals than below them.
 */

import { THEATRE_LINE_HEIGHT } from "./labelLayout";

const ENLARGED = 6; // times. Measured larger, to find edges between two pixels.
const MARGIN = 0.5; // em, for letters that lean out of their text box

let context = null;
const found = new Map(); // font and text -> its edges
// A name measured before its font arrived was in another font.
document.fonts.addEventListener("loadingdone", () => found.clear());

/**
 * The edges of the visible letters in px, from where the baseline starts. Drawn
 * and looked at, because measureText() gives only the text box in Safari.
 */
function findInk(words, font, size) {
  const key = `${font} ${size} ${words}`;
  if (found.has(key)) return found.get(key);
  context ??= document
    .createElement("canvas")
    .getContext("2d", { willReadFrequently: true });
  const { canvas } = context;
  const em = size * ENLARGED;
  const [originX, originY] = [Math.ceil(em * MARGIN), Math.ceil(em * 1.2)];
  const setFont = () => (context.font = font.replace("SIZE", `${em}px`));
  setFont();
  canvas.width = Math.ceil(context.measureText(words).width) + 2 * originX;
  canvas.height = Math.ceil(em * 1.7);
  setFont(); // a new size resets everything
  context.fillText(words, originX, originY);
  const { width, height } = canvas;
  const { data } = context.getImageData(0, 0, width, height);
  let [left, right, top] = [width, 0, height];
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 128) continue;
    const pixel = (i - 3) / 4;
    const x = pixel % width;
    left = Math.min(left, x);
    right = Math.max(right, x + 1);
    top = Math.min(top, Math.floor(pixel / width));
  }
  const ink = {
    left: (left - originX) / ENLARGED,
    right: (right - originX) / ENLARGED,
    ascent: (originY - top) / ENLARGED,
  };
  found.set(key, ink);
  return ink;
}

/**
 * Places the lines around (0, 0), and gives the size of the label they need.
 * The baseline depends only on the font's capitals, so it's the same for every
 * name, whether or not it has a "y" or a "g".
 *
 * @param {SVGTextElement} text - with a <tspan> for each line, or just its text
 * @param {{x: number, y: number}} padding - around the visible letters, and
 *   above and below the capitals
 */
export function fitLabel(text, padding) {
  const style = getComputedStyle(text);
  const size = parseFloat(style.fontSize);
  const font = `${style.fontStyle} ${style.fontWeight} SIZE ${style.fontFamily}`;
  const spans = text.querySelectorAll("tspan");
  const lines = (spans.length > 0 ? [...spans] : [text]).map((element) => ({
    element,
    ...findInk(element.textContent, font, size),
  }));
  // Whole pixels, or a screen of normal density would shift the letters itself.
  const capitals = Math.round(findInk("H", font, size).ascent);
  const longest = Math.max(...lines.map(({ left, right }) => right - left));
  const width = Math.ceil(longest) + 2 * padding.x;
  const height =
    capitals + (lines.length - 1) * THEATRE_LINE_HEIGHT + 2 * padding.y;

  lines.forEach(({ element, left, right }, i) => {
    element.setAttribute("x", -(left + right) / 2);
    element.setAttribute(
      "y",
      padding.y + capitals + i * THEATRE_LINE_HEIGHT - height / 2
    );
  });
  return { width, height };
}

/** The nearest middle that puts both ends of a label on whole pixels. */
export const snapMiddle = (middle, length) =>
  Math.round(middle - length / 2) + length / 2;
