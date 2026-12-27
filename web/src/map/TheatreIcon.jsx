/**
 * The little theatre that marks each one on the map, centred on (0, 0). Every
 * theme uses these same pieces and styles them in its look.css.
 */

export const ICON_HALF_WIDTH = 11;
export const ICON_HALF_HEIGHT = 9.5;

const ROOF = "M-11-2.2 0-9.4 11-2.2Z";
const WALL = "M-8.8-2.6H8.8V8.6H-8.8Z";
const STEP = "M-10 7.6H10V9.4H-10Z";
const DOORS = "M-6.6.9h2.6v6.9h-2.6ZM-1.3.9h2.6v6.9h-2.6ZM4 .9h2.6v6.9H4Z";
const SILHOUETTE = "M-11-2.2 0-9.4 11-2.2 8.8-2V7.6H10V9.4H-10V7.6H-8.8V-2Z";

// Marquee bulbs along the edge of the roof
const BULBS = [-1, -2 / 3, -1 / 3, 0, 1 / 3, 2 / 3, 1].map((side) => ({
  cx: side * 11.3,
  cy: -2.6 - (1 - Math.abs(side)) * 7.6,
}));

function TheatreIcon() {
  return (
    <>
      {/* The keyboard's outline: the icon's own shape, in three widths */}
      <g className="icon-focus">
        <path className="focus-outer" d={SILHOUETTE} />
        <path className="focus-line" d={SILHOUETTE} />
        <path className="focus-gap" d={SILHOUETTE} />
      </g>
      <circle className="icon-glow" r="17" />
      <path className="icon-shadow" d={SILHOUETTE} />
      <path className="icon-wall" d={WALL} />
      <path className="icon-step" d={STEP} />
      <path className="icon-doors" d={DOORS} />
      <path className="icon-roof" d={ROOF} />
      <g className="icon-bulbs">
        {BULBS.map((bulb) => (
          <circle key={bulb.cx} {...bulb} r="1.25" />
        ))}
      </g>
    </>
  );
}

export default TheatreIcon;
