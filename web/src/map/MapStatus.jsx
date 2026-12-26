/** Tells visitors when the streets are still loading or could not load. */
function MapStatus({ status, onRetry }) {
  return (
    <div className="map-status" role="status">
      {status === "loading" && (
        <p className="map-note is-loading">Drawing the streets…</p>
      )}
      {status === "failed" && (
        <div className="map-note">
          <p>The streets couldn’t load. You can still choose a theatre.</p>
          <button type="button" onClick={onRetry}>
            Try again
          </button>
        </div>
      )}
    </div>
  );
}

export default MapStatus;
