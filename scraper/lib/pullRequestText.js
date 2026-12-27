/** Writes the weekly pull request's description, in GitHub's Markdown. */

const TYPE_NAMES = { OTHER: "other" };
const typeName = (type) => TYPE_NAMES[type] ?? type.toLowerCase();

/**
 * Anyone can edit Wikipedia, so its words must stay plain text here: no links
 * or pictures, and no "@name" that would notify a stranger.
 */
const plain = (text) =>
  text
    .replaceAll("&", "&amp;")
    .replace(/[\\`*_{}[\]<>()|~]/g, "\\$&")
    .replace(/[@#]/g, "$&<!-- -->");

const wikipediaUrl = ({ wikipediaTitle }) =>
  `https://en.wikipedia.org/wiki/${encodeURIComponent(
    wikipediaTitle.replaceAll(" ", "_")
  ).replace(/[()]/g, (bracket) => (bracket === "(" ? "%28" : "%29"))}`;

const link = (theatre) => `[${plain(theatre.name)}](${wikipediaUrl(theatre)})`;

function describe({ showName, type, status }, note) {
  if (showName) {
    return `${plain(showName)} (${type ? typeName(type) : "type unconfirmed"})`;
  }
  const words = status ? plain(status) : "No show listed";
  return note ? `${words}. Wikipedia says “${plain(note)}”` : words;
}

function table(headings, rows) {
  const line = (cells) => `| ${cells.join(" | ")} |`;
  return [line(headings), line(headings.map(() => "---")), ...rows.map(line)];
}

/** A heading with its table, or nothing if there are no rows. */
const section = (title, intro, headings, rows) =>
  rows.length === 0
    ? []
    : [`### ${title} (${rows.length})`, "", ...(intro ? [intro, ""] : []),
        ...table(headings, rows), ""];

/**
 * `changes` compares with the live site, so a pull request updated week after
 * week always lists everything it would change.
 */
export function describePullRequest({
  theatres,
  shows,
  changes,
  kept,
  unconfirmed,
  notes,
  lastUpdated,
}) {
  const theatreOf = (id) => theatres.find((theatre) => theatre.id === id);
  const noteOf = (id) => notes.find((n) => n.theatreId === id)?.note;
  const showAt = (id) => shows.find((show) => show.theatreId === id);
  const changeRows = (list) =>
    list.map(({ theatreId, before, after }) => [
      link(theatreOf(theatreId)),
      describe(before),
      describe(after, noteOf(theatreId)),
    ]);
  const isUnchanged = Object.values(changes).every((list) => !list.length);
  const headings = ["Theatre (Wikipedia)", "On the site now", "After merging"];

  return [
    "The weekly job read every theatre’s Wikipedia page. **Nothing changes on the site until you merge this.**",
    "",
    ...(isUnchanged
      ? [
          `No listings differ from the site. Merging only renews its “Listings updated” date, now ${lastUpdated.slice(0, 10)}. You can also close this.`,
          "",
        ]
      : []),
    ...section("Opened", "Nothing was listed here before.", headings, changeRows(changes.opened)),
    ...section("Closed", "Nothing is listed here now.", headings, changeRows(changes.closed)),
    ...section("Changed to another show", "", headings, changeRows(changes.replaced)),
    ...section("Same show or status, different details", "", headings, changeRows(changes.details)),
    ...section(
      "Kept old data",
      "These could not be read this week, so they keep their last good entry. Please check them yourself.",
      ["Theatre (Wikipedia)", "Kept", "Why"],
      kept.map(({ theatreId, problem }) => [
        link(theatreOf(theatreId)),
        describe(showAt(theatreId)),
        problem,
      ])
    ),
    ...section(
      "Unconfirmed production types",
      "Two sources must agree on a type. These shows appear without one, and the type filter leaves them out. To settle one, add it to `data/showOverrides.json` on `main`, with a reason and source, then run the job again.",
      ["Show", "Theatre (Wikipedia)", "What the sources say"],
      unconfirmed.map(({ theatreId, showName, evidence }) => [
        plain(showName),
        link(theatreOf(theatreId)),
        evidence,
      ])
    ),
    "<details>",
    `<summary>Every theatre, with its Wikipedia page (${theatres.length})</summary>`,
    "",
    ...table(
      ["Theatre (Wikipedia)", "After merging"],
      theatres.map((theatre) => [link(theatre), describe(showAt(theatre.id))])
    ),
    "",
    "</details>",
    "",
    "Please don’t add commits to this branch: the job rebuilds it every week, and stops if it finds someone else’s work there.",
    "",
  ].join("\n");
}
