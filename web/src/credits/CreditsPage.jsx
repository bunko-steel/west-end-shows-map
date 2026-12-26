import photoData from "../../../data/photos.json";
import { theatres } from "../shared/theatres";
import "./credits.css";

const nameOf = new Map(theatres.map(({ id, name }) => [id, name]));
const photos = photoData.photos
  .map((photo) => ({ ...photo, theatre: nameOf.get(photo.theatreId) }))
  .sort((a, b) => a.theatre.localeCompare(b.theatre));

function CreditsPage() {
  return (
    <main className="credits">
      <a className="credits-back" href="/">
        Back to the map
      </a>
      <h1>Credits</h1>

      <h2>Photos</h2>
      <p>
        Every theatre photo comes from Wikimedia Commons, and was changed as
        described below it.
      </p>
      <p>
        Photos under a CC BY-SA licence stay under that same licence, including
        the adapted copies on this site. You may reuse them on its terms.
      </p>
      <ul>
        {photos.map((photo) => (
          <li key={photo.theatreId}>
            <h3>{photo.theatre}</h3>
            <p>
              <a href={photo.page}>{photo.title}</a> by {photo.author}
            </p>
            <p>
              Licence:{" "}
              {photo.licenceUrl ? (
                <a href={photo.licenceUrl}>{photo.licence}</a>
              ) : (
                photo.licence
              )}
            </p>
            {/* Shown when the author asks for particular wording. */}
            {photo.credit !== photo.author && <p>Credit: {photo.credit}</p>}
            <p>{photo.changes}</p>
          </li>
        ))}
      </ul>

      <h2>Map and listings</h2>
      <p>
        Map data ©{" "}
        <a href="https://www.openstreetmap.org/copyright">
          OpenStreetMap contributors
        </a>
        . Show listings come from{" "}
        <a href="https://en.wikipedia.org/">Wikipedia</a> and{" "}
        <a href="https://www.wikidata.org/">Wikidata</a>.
      </p>
    </main>
  );
}

export default CreditsPage;
