import "./ticket.css";

// Deterministic string hash for theatre id
function hashSeed(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash) || 1;
}

// Decorative barcode for the theatre description
// Doesn't encode anything, purely decorative
function DecorativeBarcode({ seed, width = 34, height = 46 }) {
  const bars = [];
  let x = 0;
  let s = hashSeed(seed);
  while (x < width) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const barWidth = 1 + (s % 3);
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const gap = 1 + (s % 2);
    if (x + barWidth <= width) bars.push({ x, w: barWidth });
    x += barWidth + gap;
  }
  return (
    <svg width={width} height={height} aria-hidden="true">
      {bars.map((bar, i) => (
        <rect
          key={i}
          x={bar.x}
          y={0}
          width={bar.w}
          height={height}
          fill="var(--cream)"
        />
      ))}
    </svg>
  );
}

// Data format: "<Theatre Name>, <Street>, London"
// Drops leading segment if name is duplicated
function locationLine(theatre) {
  if (!theatre.address) return null;
  const parts = theatre.address.split(",").map((p) => p.trim());
  const rest = parts[0] === theatre.name ? parts.slice(1) : parts;
  const text = rest.join(", ");
  return text || null;
}

// Longer than any real title: usually a note, such as a closure notice.
const LONG_HEADLINE = 50;

function formatDate(isoDate) {
  if (!isoDate) return "Unknown";
  return new Date(isoDate).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function DetailCard({ theatre, onClose, lastUpdated }) {
  const isPlaying = Boolean(theatre.showName);
  const headline = theatre.showName || theatre.name;
  const location = locationLine(theatre);

  return (
    <article className="ticket">
      <div className="ticket-main">
        <div className="ticket-row">
          <div className="ticket-field is-id">
            Stub
            <strong>{theatre.id}</strong>
          </div>
          <strong
            className={`ticket-status ${isPlaying ? "" : "needs-checking"}`}
          >
            {isPlaying ? "Now playing" : "Check listings"}
          </strong>
        </div>

        <div className="ticket-show">
          <h2 className={headline.length > LONG_HEADLINE ? "is-long" : ""}>
            {headline}
          </h2>
          {isPlaying && <p className="ticket-venue">{theatre.name}</p>}
          {location && <p>{location}</p>}
          {!isPlaying && (
            <p className="ticket-note">
              No current production listed on this theatre’s Wikipedia page.
            </p>
          )}
        </div>

        <div className="ticket-row">
          <div className="ticket-field">
            Listings updated
            <strong>{formatDate(lastUpdated)}</strong>
          </div>
          <div className="ticket-field">
            Source
            <strong>Wikipedia</strong>
          </div>
        </div>
      </div>

      {/* Torn-off edge, purely decorative */}
      <div className="ticket-stub" aria-hidden="true">
        <div className="ticket-stub-frame">
          <span>Admit one</span>
          <span className="ticket-stub-name">West End</span>
          <DecorativeBarcode seed={theatre.id} width={48} height={34} />
        </div>
      </div>

      <button
        type="button"
        className="ticket-close"
        onClick={onClose}
        aria-label="Close"
      >
        {/* Drawn, because a × character sits off centre in most fonts */}
        <svg viewBox="-14 -14 28 28" aria-hidden="true">
          <circle r="13.25" />
          <path d="M-3.3-3.3 3.3 3.3M3.3-3.3-3.3 3.3" />
        </svg>
      </button>
    </article>
  );
}

export default DetailCard;
