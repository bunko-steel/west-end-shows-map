import theatreData from "../../../data/theatres.json";
import showsData from "../../../data/shows.json";

const shows = new Map(showsData.shows.map((show) => [show.theatreId, show]));

/**
 * Every theatre with its current show. theatres.json rarely changes, while
 * shows.json is rewritten by the scraper.
 *
 * showName, type and status are null when unknown or not needed.
 */
export const theatres = theatreData.map((theatre) => {
  const { showName, type, status } = shows.get(theatre.id);
  return { ...theatre, showName, type, status };
});

export const lastUpdated = showsData.lastUpdated;
