import Barcode from "./Barcode";
import TicketImage from "./TicketImage";
import { titleSize } from "./titleSize";
import "./ticket.css";

// Addresses in the data end in "London", and some start with the theatre name.
function locationLine({ name, address }) {
  if (!address) return "London";
  const parts = address.split(",").map((part) => part.trim());
  return (parts[0] === name ? parts.slice(1) : parts).join(", ");
}

const formatDate = (isoDate) =>
  new Date(isoDate).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

function DetailCard({ theatre, onClose, lastUpdated }) {
  const { name, showName, type, status } = theatre;
  const title = showName ?? name;

  return (
    <article className="ticket">
      <div className="ticket-strip" aria-hidden="true">
        <span>Admit one</span>
      </div>

      {/* The key gives each theatre a fresh image, never the last one's */}
      <TicketImage key={theatre.id} theatre={theatre} />

      <div className="ticket-info">
        <p className="ticket-tags">
          {type && <span className="ticket-type">{type}</span>}
          <span>{showName ? "Now playing" : (status ?? "No show listed")}</span>
        </p>
        <h2 className={titleSize(title)}>{title}</h2>
        <p className="ticket-venue">
          {showName && <strong>{name}</strong>}
          {locationLine(theatre)}
        </p>
        <p className="ticket-source">
          Listings updated {formatDate(lastUpdated)} ·{" "}
          <a
            href={`https://en.wikipedia.org/wiki/${encodeURIComponent(
              theatre.wikipediaTitle.replaceAll(" ", "_")
            )}`}
            target="_blank"
            rel="noreferrer"
          >
            Wikipedia
          </a>
        </p>
      </div>

      {/* The torn-off end, purely decorative */}
      <div className="ticket-end" aria-hidden="true">
        <Barcode seed={theatre.id} />
      </div>

      <button
        type="button"
        className="ticket-close"
        onClick={onClose}
        aria-label="Close"
      >
        {/* Drawn, because a × character sits off centre in most fonts */}
        <svg viewBox="-14 -14 28 28" aria-hidden="true">
          <circle r="13" />
          <path d="M-4-4 4 4M4-4-4 4" />
        </svg>
      </button>
    </article>
  );
}

export default DetailCard;
