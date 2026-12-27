/** Measures and places what ChosenPlace.jsx draws, directly on the page. */

import { POINTER_LENGTH } from "./labelLayout";
import { fitLabel, snapMiddle } from "./labelText";

const PADDING = { x: 13, y: 9 };
const POINTER_HALF_WIDTH = 6;

/** Centres the name, and gives the label's size. */
export const measureLabel = (element) =>
  fitLabel(element.querySelector("text"), PADDING);

/** From the label's middle: a triangle on the side nearest the building. */
function getPointer({ side, halfWidth, halfHeight }, slide) {
  const [w, h] = [halfWidth - 1, halfHeight - 1]; // tucked under the edge
  const [reach, half] = [POINTER_LENGTH + 1, POINTER_HALF_WIDTH];
  return {
    right: `M${-w} ${-half}l${-reach} ${half}l${reach} ${half}Z`,
    left: `M${w} ${-half}l${reach} ${half}l${-reach} ${half}Z`,
    above: `M${-slide - half} ${h}l${half} ${reach}l${half} ${-reach}Z`,
    below: `M${-slide - half} ${-h}l${half} ${-reach}l${half} ${reach}Z`,
  }[side];
}

/** Moves it all into place. `slide` is how far the label moves to stay in view. */
export function drawChosen(element, { x, y, scale }, spot, slide) {
  const { halfWidth, halfHeight } = spot;
  element.setAttribute("transform", `translate(${x} ${y})`);
  element
    .querySelector(".chosen-size")
    ?.setAttribute("transform", `scale(${scale})`);
  const left = snapMiddle(spot.x + slide, 2 * halfWidth) - x;
  const top = snapMiddle(spot.y, 2 * halfHeight) - y;
  element
    .querySelector(".chosen-label")
    .setAttribute("transform", `translate(${left} ${top})`);
  for (const rect of element.querySelectorAll("rect")) {
    const inset = rect.matches(".label-trim") ? 3 : 0;
    rect.setAttribute("x", inset - halfWidth);
    rect.setAttribute("y", inset - halfHeight);
    rect.setAttribute("width", 2 * (halfWidth - inset));
    rect.setAttribute("height", 2 * (halfHeight - inset));
  }
  const pointer = getPointer(spot, slide);
  for (const path of element.querySelectorAll(".label-edge path, .label-fill path")) {
    path.setAttribute("d", pointer);
  }
}
