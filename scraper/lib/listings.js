/**
 * Reads what each theatre is showing, compares it with the listings we had,
 * and decides whether the result can be trusted. Changes no files.
 */

import { findProductionType, TYPES } from "./productionType.js";
import { callApi, fetchPages, WIKIDATA, WIKIPEDIA } from "./wikimedia.js";
import { readProduction } from "./wikitext.js";

const NOTHING_LISTED = { showName: null, type: null, status: null };
// A longer "title", or one with markup left in it, is a page we misread.
const MAX_TITLE_LENGTH = 150;
const MARKUP = /[[\]{}<>|]/;

/** Reads one theatre's page. `problem` says why it can't be trusted. */
function readPage(page) {
  // A renamed or damaged page would otherwise look like a theatre with no show.
  if (!page) return { problem: "its Wikipedia page was not found" };
  const content = page.revisions?.[0]?.slots?.main?.content;
  if (!content) return { problem: "its Wikipedia page came back empty" };
  const production = readProduction(content);
  if (!production.hasField) {
    return { problem: "its Wikipedia page has no “production” line" };
  }
  const { title } = production;
  if (title && (title.length > MAX_TITLE_LENGTH || MARKUP.test(title))) {
    return { problem: "the show’s name on Wikipedia could not be read" };
  }
  return production;
}

/** Returns a Map from link target to { type, evidence }. */
async function fetchTypes(linkTargets) {
  if (linkTargets.length === 0) return new Map();
  const articles = await fetchPages(WIKIPEDIA, linkTargets, {
    prop: "description|pageprops",
    ppprop: "wikibase_item",
  });
  const wikidataId = (target) =>
    articles.get(target)?.pageprops?.wikibase_item;

  const forms = new Map();
  const ids = [...new Set(linkTargets.map(wikidataId).filter(Boolean))];
  for (let i = 0; i < ids.length; i += 50) {
    const { entities } = await callApi(WIKIDATA, {
      action: "wbgetentities",
      ids: ids.slice(i, i + 50).join("|"),
      props: "claims",
    });
    for (const [id, entity] of Object.entries(entities)) {
      forms.set(
        id,
        (entity.claims?.P7937 ?? []).map((c) => c.mainsnak.datavalue?.value.id)
      );
    }
  }

  return new Map(
    linkTargets.map((linkTarget) => [
      linkTarget,
      findProductionType({
        linkTarget,
        article: articles.get(linkTarget),
        forms: forms.get(wikidataId(linkTarget)) ?? [],
      }),
    ])
  );
}

function describeEvidence(result) {
  if (!result) return "no article of its own";
  return Object.entries(result.evidence)
    .map(([source, type]) => `${source}: ${type ?? "nothing"}`)
    .join(", ");
}

/**
 * Looks up every theatre. One that can't be read keeps its entry from
 * `lastGood`, the listings we already have. Returns:
 * - shows: the new listings, in the order of `theatres`
 * - kept: [{ theatreId, problem }], the ones that kept old data
 * - unconfirmed: [{ theatreId, showName, evidence }], types left empty
 * - notes: [{ theatreId, note }], lines that aren't the name of a show
 */
export async function readListings({ theatres, overrides, lastGood }) {
  for (const [show, { type }] of Object.entries(overrides.types)) {
    if (!TYPES.includes(type)) throw new Error(`Unknown type for ${show}`);
  }

  const pages = await fetchPages(
    WIKIPEDIA,
    theatres.map((theatre) => theatre.wikipediaTitle),
    { prop: "revisions", rvprop: "content", rvslots: "main" }
  );
  const productions = theatres.map(({ id, wikipediaTitle }) => ({
    theatreId: id,
    ...readPage(pages.get(wikipediaTitle)),
  }));
  const found = await fetchTypes(
    productions.map((p) => p.linkTarget).filter(Boolean)
  );

  const [kept, unconfirmed, notes] = [[], [], []];
  const shows = productions.map((production) => {
    const { theatreId, problem, title, linkTarget, note } = production;
    if (problem) {
      kept.push({ theatreId, problem });
      const old = lastGood.find((show) => show.theatreId === theatreId);
      return old ?? { theatreId, ...NOTHING_LISTED };
    }
    if (note) notes.push({ theatreId, note });
    if (!title) {
      const status = overrides.statuses[theatreId]?.status ?? null;
      return { theatreId, showName: null, type: null, status };
    }
    const result = found.get(linkTarget);
    const type = overrides.types[title]?.type ?? result?.type ?? null;
    if (!type) {
      const evidence = describeEvidence(result);
      unconfirmed.push({ theatreId, showName: title, evidence });
    }
    return { theatreId, showName: title, type, status: null };
  });
  return { shows, kept, unconfirmed, notes };
}

/** Sorts the differences into four lists of { theatreId, before, after }. */
export function compareListings(oldShows, newShows) {
  const changes = { opened: [], closed: [], replaced: [], details: [] };
  for (const after of newShows) {
    const { theatreId } = after;
    const before =
      oldShows.find((show) => show.theatreId === theatreId) ?? NOTHING_LISTED;
    const change = { theatreId, before, after };
    if (before.showName !== after.showName) {
      if (!before.showName) changes.opened.push(change);
      else if (!after.showName) changes.closed.push(change);
      else changes.replaced.push(change);
    } else if (before.type !== after.type || before.status !== after.status) {
      changes.details.push(change);
    }
  }
  return changes;
}

export const countChanges = (changes) => Object.values(changes).flat().length;

/**
 * The most that can happen between two updates before we stop believing it.
 *
 * Usually none to three listings change in a week. The busiest time is
 * January, when several Christmas shows end together, and a quarter (9 of
 * today's 37 shows) leaves room for that. More than that at once is far more
 * likely to be a change to Wikipedia's page format, or a fault of ours.
 * Replacements get more room, because a pull request left open for months lets
 * real ones pile up, and a misread page rarely gives a believable new name.
 */
const LIMITS = {
  unreadable: 1 / 4, // of all theatres
  closed: 1 / 4, // of the shows we had, as are the next two
  typesLost: 1 / 4,
  replaced: 1 / 2,
};

/** Returns a sentence for each limit that was passed. Empty means sound. */
export function findBreakage({ oldShows, shows, kept }) {
  const changes = compareListings(oldShows, shows);
  const hadShows = oldShows.filter((show) => show.showName).length;
  const typesLost = changes.details.filter(
    ({ before, after }) => before.type && !after.type
  );
  const checks = [
    [LIMITS.unreadable, kept.length, shows.length, "theatres could not be read"],
    [LIMITS.closed, changes.closed.length, hadShows, "shows disappeared"],
    [LIMITS.typesLost, typesLost.length, hadShows, "shows lost their type"],
    [LIMITS.replaced, changes.replaced.length, hadShows, "shows were replaced"],
  ];
  const problems = checks
    .filter(([limit, count, total]) => count > total * limit)
    .map(
      ([limit, count, total, what]) =>
        `${count} of ${total} ${what}. The limit is ${Math.floor(total * limit)}.`
    );
  if (!shows.some((show) => show.showName)) {
    problems.push("No shows were found at all.");
  }
  return problems;
}
