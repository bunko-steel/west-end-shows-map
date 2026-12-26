import "./mapOptions.css";

/** Ways to move around the map and choose what it shows. */
function MapOptions({ showTube, onToggleTube, onSurprise, onReset }) {
  return (
    <div className="options">
      <button type="button" className="option-button" onClick={onSurprise}>
        Surprise me
      </button>
      <button
        type="button"
        className="option-button is-quiet"
        onClick={onReset}
      >
        Reset view
      </button>
      <button
        type="button"
        className="option-switch"
        role="switch"
        aria-checked={showTube}
        onClick={onToggleTube}
      >
        Tube lines and stations
        <span className="switch-track" aria-hidden="true" />
      </button>
    </div>
  );
}

export default MapOptions;
