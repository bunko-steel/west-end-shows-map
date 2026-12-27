/**
 * The theatre or station that is picked out: its name on a solid label with a
 * pointer, and for a theatre, a larger building lifted off the map. It is drawn
 * last, so that close neighbours never cover it. chosenLabel.js places it.
 *
 * The theatre's own marker stays in the page underneath, unseen, because that
 * is the button.
 */

import TheatreIcon from "./TheatreIcon";

function ChosenPlace({ ref, id, lines, isTheatre }) {
  return (
    <g ref={ref} className="chosen" aria-hidden="true">
      {isTheatre && (
        <g className="chosen-size">
          <ellipse className="chosen-shadow" cy="10.4" rx="15" ry="3.4" />
          {/* The key makes each new choice rise up again. */}
          <g key={id} className="chosen-building">
            <TheatreIcon />
          </g>
        </g>
      )}
      <g
        className="chosen-label"
        onClick={(event) => event.stopPropagation()} // the map would close the ticket
      >
        <g className="label-edge">
          <rect />
          <path />
        </g>
        <g className="label-fill">
          <rect />
          <path />
        </g>
        <rect className="label-trim" />
        <text>
          {/* labelText.js gives each line its place. */}
          {lines.map((line) => (
            <tspan key={line}>{line}</tspan>
          ))}
        </text>
      </g>
    </g>
  );
}

export default ChosenPlace;
