/**
 * Finds what each theatre is showing, and what type of production it is, from
 * Wikipedia and Wikidata. Writes data/shows.json and lists what changed.
 *
 * If anything fails, the existing file is kept. Corrections made by hand live
 * in data/showOverrides.json, which this script reads but never changes.
 */

import fs from "fs/promises";
import { findProductionType, TYPES } from "./lib/productionType.js";
import { callApi, fetchPages, WIKIDATA, WIKIPEDIA } from "./lib/wikimedia.js";
import { readProduction } from "./lib/wikitext.js";

const dataFile = (name) => new URL(`../data/${name}.json`, import.meta.url);
const readData = async (name) =>
  JSON.parse(await fs.readFile(dataFile(name), "utf-8"));

async function fetchProductions(theatres) {
  const pages = await fetchPages(
    WIKIPEDIA,
    theatres.map((theatre) => theatre.wikipediaTitle),
    { prop: "revisions", rvprop: "content", rvslots: "main" }
  );
  return theatres.map((theatre) => {
    const page = pages.get(theatre.wikipediaTitle);
    // A renamed page would otherwise look like a theatre with no show.
    if (!page) throw new Error(`No Wikipedia page "${theatre.wikipediaTitle}"`);
    const { content } = page.revisions[0].slots.main;
    return { theatre, ...readProduction(content) };
  });
}

/** Returns a Map from link target to { type, evidence }. */
async function fetchTypes(linkTargets) {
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

function printChanges(oldShows, newShows, theatres) {
  const nameOf = (shows, id) =>
    shows.find((show) => show.theatreId === id)?.showName ?? "no show";
  const changes = theatres
    .map(({ id, name }) => ({
      name,
      before: nameOf(oldShows, id),
      after: nameOf(newShows, id),
    }))
    .filter(({ before, after }) => before !== after);
  console.log(`\n${changes.length} listings changed:`);
  for (const { name, before, after } of changes) {
    console.log(`  ${name}: ${before} -> ${after}`);
  }
}

async function main() {
  const theatres = await readData("theatres");
  const overrides = await readData("showOverrides");
  const old = await readData("shows");

  for (const [show, { type }] of Object.entries(overrides.types)) {
    if (!TYPES.includes(type)) throw new Error(`Unknown type for ${show}`);
  }

  const productions = await fetchProductions(theatres);
  if (!productions.some((production) => production.title)) {
    throw new Error("No shows found at all, so the page format may have changed");
  }
  const found = await fetchTypes(
    productions.map((p) => p.linkTarget).filter(Boolean)
  );

  const unconfirmed = [];
  const shows = productions.map(({ theatre, title, linkTarget, note }) => {
    if (note) console.log(`Note, not a show, at ${theatre.name}: "${note}"`);
    if (!title) {
      const status = overrides.statuses[theatre.id]?.status ?? null;
      return { theatreId: theatre.id, showName: null, type: null, status };
    }
    const result = found.get(linkTarget);
    const type = overrides.types[title]?.type ?? result?.type ?? null;
    if (!type) unconfirmed.push(`${title} (${describeEvidence(result)})`);
    return { theatreId: theatre.id, showName: title, type, status: null };
  });

  printChanges(old.shows, shows, theatres);
  console.log(`\n${unconfirmed.length} types could not be confirmed:`);
  unconfirmed.forEach((line) => console.log(`  ${line}`));

  const output = { lastUpdated: new Date().toISOString(), shows };
  await fs.writeFile(dataFile("shows"), JSON.stringify(output, null, 2) + "\n");
  console.log(`\nWrote ${shows.length} theatres to data/shows.json.`);
}

main().catch((error) => {
  console.error(`\nFailed: ${error.message}`);
  console.error("data/shows.json was not changed. Run this again later.");
  process.exitCode = 1;
});
