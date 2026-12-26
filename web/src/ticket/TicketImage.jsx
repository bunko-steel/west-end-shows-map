import { useState } from "react";
import { photoFor } from "../shared/photos";
import { titleSize } from "./titleSize";

/**
 * A photo of the theatre with its credit, or a typographic design when there
 * is no suitable photo or it fails to load.
 */
function TicketImage({ theatre }) {
  const photo = photoFor(theatre.id);
  const [state, setState] = useState("loading");

  if (!photo || state === "failed") {
    const { name, showName } = theatre;
    const title = showName ?? name;
    const longestWord = Math.max(...title.split(/[\s-]+/).map((w) => w.length));
    // Hidden from screen readers: the information panel says the same.
    return (
      <div
        className={`ticket-image ticket-poster ${titleSize(title)}`}
        style={{ "--longest-word": longestWord }}
        aria-hidden="true"
      >
        <strong>{title}</strong>
        <span>{showName ? name : "West End"}</span>
      </div>
    );
  }

  return (
    <figure className={`ticket-image ${state === "ready" ? "is-ready" : ""}`}>
      <img
        src={photo.small}
        srcSet={`${photo.small} ${photo.smallWidth}w, ${photo.large} ${photo.largeWidth}w`}
        sizes="(max-width: 680px) 100vw, 480px"
        alt={photo.alt}
        style={{ objectPosition: photo.focus }}
        decoding="async"
        onLoad={() => setState("ready")}
        onError={() => setState("failed")}
      />
      <figcaption>
        <a href={photo.page} target="_blank" rel="noreferrer">
          Photo: {photo.credit}
        </a>
        ,{" "}
        {photo.licenceUrl ? (
          <a href={photo.licenceUrl} target="_blank" rel="noreferrer">
            {photo.licence}
          </a>
        ) : (
          photo.licence
        )}
      </figcaption>
    </figure>
  );
}

export default TicketImage;
