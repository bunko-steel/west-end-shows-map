/** Text matching for search. No React or map data in here. */

/** "St. Paul's" -> "st pauls". Also "Saint" -> "st", so either spelling works. */
export function normalise(text) {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "") // accents
    .toLowerCase()
    .replace(/['’‘`]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\bsaint\b/g, "st")
    .trim();
}

export function prepare(text) {
  const full = normalise(text);
  const core = full.replace(/^the /, ""); // "lion king" starts "The Lion King"
  return { full, core, words: full.split(" "), joined: core.replaceAll(" ", "") };
}

/** Letters added, missing, changed or swapped to turn one word into another. */
function countEdits(a, b) {
  let beforePrevious = [];
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const change = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(
        previous[j] + 1,
        row[j - 1] + 1,
        previous[j - 1] + change
      );
      const isSwap = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
      if (isSwap) row[j] = Math.min(row[j], beforePrevious[j - 2] + 1);
    }
    beforePrevious = previous;
    previous = row;
  }
  return previous[b.length];
}

/** Typing mistakes in `typed`, allowing for an unfinished word. */
function countTypos(typed, word) {
  if (word.startsWith(typed)) return 0;
  const allowed = typed.length < 4 ? 0 : typed.length < 7 ? 1 : 2;
  let fewest = Infinity;
  for (let extra = -allowed; extra <= allowed; extra++) {
    const start = word.slice(0, typed.length + extra);
    fewest = Math.min(fewest, countEdits(typed, start));
  }
  // Two mistakes are only believable if the word at least starts correctly.
  if (fewest > allowed || (fewest > 1 && typed[0] !== word[0])) return Infinity;
  return fewest;
}

/**
 * How well a name matches: 0 is exact, higher is weaker, null is no match.
 * From 4 upwards, the match relies on a spelling mistake.
 *
 * @param query - from prepare()
 * @param name - from prepare()
 * @param {string[]} kindWords - words such as "station" that aren't part of the
 *   name but may be typed with it
 */
export function scoreMatch(query, name, kindWords = []) {
  if (query.full === name.full || query.core === name.core) return 0;
  if (name.full.startsWith(query.full) || name.core.startsWith(query.core)) {
    return 1;
  }

  const isKindWord = (typed) =>
    typed.length >= 4 && kindWords.some((word) => word.startsWith(typed));
  const startsAWord = (typed) =>
    name.words.some((word) => word.startsWith(typed));
  if (query.words.every((typed) => startsAWord(typed) || isKindWord(typed))) {
    return query.words.some(startsAWord) ? 2 : 3;
  }

  // Spaces in the wrong place: "mammamia", "lesmis"
  if (query.joined.length >= 4 && name.joined.startsWith(query.joined)) return 2;
  if (query.full.length >= 3 && name.full.includes(query.full)) return 3;

  let typos = 0;
  for (const typed of query.words) {
    if (isKindWord(typed)) continue;
    typos += Math.min(...name.words.map((word) => countTypos(typed, word)));
  }
  return typos > 0 && typos < Infinity ? 3 + typos : null;
}
