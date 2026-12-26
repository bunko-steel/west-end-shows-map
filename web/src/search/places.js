/**
 * Everything that can be searched for, made from data the site already has.
 * A place is { key, kind, id, title, detail, point }, plus prepared names.
 * For a show, `id` is its theatre's id, and `type` its kind of production.
 */

import { showAliases, theatreAliases } from "./aliases";
import { prepare, scoreMatch } from "./matchText";

const KIND_WORDS = {
  show: [],
  theatre: ["theatre"],
  station: ["tube", "underground", "station"],
};
const KIND_ORDER = Object.keys(KIND_WORDS);
const TYPO_SCORE = 4; // scoreMatch() gives this or more when guessing

function makePlace(kind, id, title, detail, point, aliases = []) {
  return {
    key: `${kind}-${id}`,
    kind,
    id,
    title,
    detail,
    point,
    name: prepare(title),
    aliases: aliases.map((text) => ({ text, name: prepare(text) })),
  };
}

const byTitle = (a, b) =>
  a.name.core.localeCompare(b.name.core, "en-GB", { numeric: true });

/** Current shows from A to Z, filed under L for "The Lion King". */
export function getShowPlaces(theatres) {
  return theatres
    .filter((theatre) => theatre.showName)
    .map((theatre) =>
      makePlace(
        "show",
        theatre.id,
        theatre.showName,
        theatre.name,
        theatre,
        showAliases[theatre.showName]
      )
    )
    .sort(byTitle);
}

export function getTheatrePlaces(theatres) {
  return theatres.map((theatre) =>
    makePlace(
      "theatre",
      theatre.id,
      theatre.name,
      theatre.showName ?? theatre.status ?? "No show listed",
      theatre,
      theatreAliases[theatre.id]
    )
  );
}

/** ["Circle line", "District line"] -> "Circle and District lines" */
export function describeLines(lines) {
  const names = lines.map((line) => line.replace(/ line$/, "")).sort();
  if (names.length === 0) return "";
  if (names.length === 1) return `${names[0]} line`;
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)} lines`;
}

export function getStationPlaces(stations) {
  return stations.map((station) =>
    makePlace(
      "station",
      station.id,
      station.name,
      describeLines(station.lines),
      station
    )
  );
}

/** The best matches first. A place found by another name says which one. */
export function searchPlaces(places, text) {
  const query = prepare(text);
  if (!query.full) return [];

  const matches = [];
  for (const place of places) {
    const kindWords = KIND_WORDS[place.kind];
    let score = scoreMatch(query, place.name, kindWords) ?? Infinity;
    let matchedAlias = null;
    for (const alias of place.aliases) {
      const aliasScore = scoreMatch(query, alias.name, kindWords) ?? Infinity;
      // Real names win ties, by a little.
      if (aliasScore + 0.5 < score) {
        score = aliasScore + 0.5;
        matchedAlias = alias.text;
      }
    }
    if (score < Infinity) matches.push({ ...place, score, matchedAlias });
  }

  // Guesses at misspellings only help when nothing really matches.
  const real = matches.filter((match) => match.score < TYPO_SCORE);
  return (real.length > 0 ? real : matches).sort(
    (a, b) =>
      a.score - b.score ||
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
      byTitle(a, b)
  );
}
