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

/**
 * A theatre with a current show, of one type if `type` is given. Never the one
 * picked last time, and not the one already open, unless nothing else is left.
 */
export function pickRandomShow(theatres, { type, lastId, openId }) {
  const shows = theatres.filter(
    (theatre) => theatre.showName && (!type || theatre.type === type)
  );
  const others = shows.filter(({ id }) => id !== lastId);
  const surprises = others.filter(({ id }) => id !== openId);
  const [choices = []] = [surprises, others, shows].filter((c) => c.length > 0);
  return choices[Math.floor(Math.random() * choices.length)];
}

export const lastUpdated = showsData.lastUpdated;
