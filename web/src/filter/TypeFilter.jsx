import "./filter.css";

/**
 * One choice of production type, with "All" first to clear it. Radio buttons,
 * so the arrow keys work and screen readers say how many choices there are.
 *
 * @param {{type: string, label: string, count: number}[]} types
 * @param {number} total - every current show
 * @param {string|null} chosen - a type, or null for all
 */
function TypeFilter({ types, total, chosen, onChange }) {
  const choices = [{ type: null, label: "All", count: total }, ...types];
  return (
    <fieldset className="filter">
      <legend className="visually-hidden">Show on the map</legend>
      {choices.map(({ type, label, count }) => (
        <label key={label} className="filter-choice">
          <input
            type="radio"
            name="show-type"
            checked={type === chosen}
            onChange={() => onChange(type)}
          />
          {label} <span className="filter-count">{count}</span>
        </label>
      ))}
    </fieldset>
  );
}

export default TypeFilter;
