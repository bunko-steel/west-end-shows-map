import { useEffect, useState } from "react";

const SLOW_MS = 8000;

/** A new one for each attempt, so each has its full time before it is slow. */
function LoadingNote({ onRetry }) {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!isSlow) return <p className="map-note is-loading">Drawing the streets…</p>;
  return (
    <Note
      text="The streets are taking longer than usual. You can still choose a theatre."
      onRetry={onRetry}
    />
  );
}

function Note({ text, onRetry }) {
  return (
    <div className="map-note">
      <p>{text}</p>
      <button type="button" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

/**
 * Tells visitors when the streets are still loading or could not load.
 *
 * @param {"loading" | "ready" | "failed"} status
 * @param {number} attempt - goes up each time the visitor tries again
 * @param {string} [failedTheme] - a map style that could not load
 */
function MapStatus({ status, attempt, onRetry, failedTheme, onRetryTheme }) {
  return (
    <div className="map-status" role="status">
      {status === "loading" && <LoadingNote key={attempt} onRetry={onRetry} />}
      {status === "failed" && (
        <Note
          text="The streets couldn’t load. You can still choose a theatre."
          onRetry={onRetry}
        />
      )}
      {status === "ready" && failedTheme && (
        <Note text={`${failedTheme} couldn’t load.`} onRetry={onRetryTheme} />
      )}
    </div>
  );
}

export default MapStatus;
