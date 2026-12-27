/**
 * Finds what each theatre is showing, and what type of production it is, from
 * Wikipedia and Wikidata. Writes data/shows.json and lists what changed.
 *
 * This is the one to run by hand. The weekly job uses weeklyListings.js.
 *
 * A theatre that can't be read keeps its old entry. If anything else fails, or
 * the result looks broken, the existing file is kept. When you have checked
 * that a big change is real, add `-- --accept-big-changes`.
 *
 * Corrections made by hand live in data/showOverrides.json, which this script
 * reads but never changes.
 */

import fs from "fs/promises";
import { parseArgs } from "util";
import {
  compareListings,
  countChanges,
  findBreakage,
  readListings,
} from "./lib/listings.js";

const dataFile = (name) => new URL(`../data/${name}.json`, import.meta.url);
const readData = async (name) =>
  JSON.parse(await fs.readFile(dataFile(name), "utf-8"));

const describe = ({ showName, type, status }) =>
  [showName ?? "no show", type ?? status].filter(Boolean).join(", ");

async function main() {
  const { values: options } = parseArgs({
    options: { "accept-big-changes": { type: "boolean" } },
  });
  const theatres = await readData("theatres");
  const overrides = await readData("showOverrides");
  const old = await readData("shows");
  const nameOf = (id) => theatres.find((theatre) => theatre.id === id).name;

  const { shows, kept, unconfirmed, notes } = await readListings({
    theatres,
    overrides,
    lastGood: old.shows,
  });

  for (const { theatreId, note } of notes) {
    console.log(`Note, not a show, at ${nameOf(theatreId)}: "${note}"`);
  }
  const changes = compareListings(old.shows, shows);
  console.log(`\n${countChanges(changes)} listings changed:`);
  for (const { theatreId, before, after } of Object.values(changes).flat()) {
    console.log(
      `  ${nameOf(theatreId)}: ${describe(before)} -> ${describe(after)}`
    );
  }
  console.log(`\n${kept.length} theatres kept their old entry:`);
  for (const { theatreId, problem } of kept) {
    console.log(`  ${nameOf(theatreId)}: ${problem}`);
  }
  console.log(`\n${unconfirmed.length} types could not be confirmed:`);
  for (const { showName, evidence } of unconfirmed) {
    console.log(`  ${showName} (${evidence})`);
  }

  const problems = findBreakage({ oldShows: old.shows, shows, kept });
  if (problems.length > 0 && !options["accept-big-changes"]) {
    throw new Error(`the results look broken. ${problems.join(" ")}`);
  }
  const output = { lastUpdated: new Date().toISOString(), shows };
  await fs.writeFile(dataFile("shows"), JSON.stringify(output, null, 2) + "\n");
  console.log(`\nWrote ${shows.length} theatres to data/shows.json.`);
}

main().catch((error) => {
  console.error(`\nFailed: ${error.message}`);
  console.error("data/shows.json was not changed. Run this again later.");
  process.exitCode = 1;
});
