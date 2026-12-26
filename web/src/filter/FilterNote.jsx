import { describeShows } from "./showTypes";
import "./filter.css";

/**
 * Says on the map which shows are picked out, with a way back to all of them.
 * Without it, a closed drawer would hide why most theatres have faded.
 *
 * `clearedFor` is the name of a place the filter was just cleared to show.
 */
function FilterNote({ ref, chosen, clearedFor, onClear }) {
  return (
    <div ref={ref} className="filter-note">
      {/* Always here, because screen readers only announce what changes. */}
      <p role="status">
        {chosen && `Showing ${describeShows(chosen)} only`}
        {clearedFor && `Filter cleared to show ${clearedFor}`}
      </p>
      {chosen && (
        <button type="button" onClick={onClear}>
          Show all
        </button>
      )}
    </div>
  );
}

export default FilterNote;
