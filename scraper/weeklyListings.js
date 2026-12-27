/**
 * The weekly job's version of scrapeShows.js, run by
 * .github/workflows/weekly-listings.yml. It decides whether there is anything
 * worth a pull request. If so, it writes shows.json and the description.
 *
 *   --data <folder>     where the data files are (default: data/)
 *   --out <folder>      where to write pull-request.md
 *   --last-week <file>  shows.json from last week's pull request, if still open
 *
 * On GitHub it also sets the output "publish" to true or false. It fails,
 * having written nothing, if the results look broken.
 */

import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { parseArgs } from "util";
import {
  compareListings,
  countChanges,
  findBreakage,
  readListings,
} from "./lib/listings.js";
import { describePullRequest } from "./lib/pullRequestText.js";

const MAX_AGE_DAYS = 28;
const DAY_MS = 24 * 60 * 60 * 1000;

const { values: options } = parseArgs({
  options: {
    data: {
      type: "string",
      default: fileURLToPath(new URL("../data", import.meta.url)),
    },
    out: { type: "string", default: "." },
    "last-week": { type: "string" },
  },
});

const readJson = async (file) => JSON.parse(await fs.readFile(file, "utf-8"));
const dataFile = (name) => path.join(options.data, `${name}.json`);

/** Adds to one of the files GitHub gives each step. Does nothing elsewhere. */
async function tellGitHub(variable, text) {
  if (process.env[variable]) {
    await fs.appendFile(process.env[variable], `${text}\n`);
  }
}

async function main() {
  const theatres = await readJson(dataFile("theatres"));
  const overrides = await readJson(dataFile("showOverrides"));
  const live = await readJson(dataFile("shows"));
  const lastWeek = options["last-week"] && (await readJson(options["last-week"]));

  const { shows, kept, unconfirmed, notes } = await readListings({
    theatres,
    overrides,
    // Last week's may be newer than the site's, if it isn't merged yet.
    lastGood: (lastWeek || live).shows,
  });
  for (const { theatreId, problem } of kept) {
    console.log(`::warning::${theatreId} kept its old entry: ${problem}`);
  }

  const problems = findBreakage({ oldShows: live.shows, shows, kept });
  if (problems.length > 0) {
    throw new Error(`The results look broken. ${problems.join(" ")}`);
  }

  const changes = compareListings(live.shows, shows);
  const age = (Date.now() - Date.parse(live.lastUpdated)) / DAY_MS;
  const reasons = [
    countChanges(changes) > 0 && `${countChanges(changes)} listings changed`,
    age > MAX_AGE_DAYS && `the site's date is ${Math.floor(age)} days old`,
    lastWeek && "last week's pull request is still open",
  ].filter(Boolean);

  const publish = reasons.length > 0;
  if (publish) {
    const lastUpdated = new Date().toISOString();
    const text = describePullRequest({
      theatres,
      shows,
      changes,
      kept,
      unconfirmed,
      notes,
      lastUpdated: live.lastUpdated,
    });
    await fs.writeFile(path.join(options.out, "pull-request.md"), text);
    await fs.writeFile(
      dataFile("shows"),
      JSON.stringify({ lastUpdated, shows }, null, 2) + "\n"
    );
    await tellGitHub("GITHUB_STEP_SUMMARY", text);
  }
  const result = publish
    ? `Pull request needed: ${reasons.join(", ")}.`
    : "No pull request needed: nothing changed, and the date is recent.";
  console.log(result);
  await tellGitHub("GITHUB_STEP_SUMMARY", result);
  await tellGitHub("GITHUB_OUTPUT", `publish=${publish}`);
}

main().catch(async (error) => {
  // One line, because GitHub reads each line of the log separately.
  const message = error.message.replace(/\s+/g, " ");
  console.log(`::error::${message} Nothing was changed.`);
  await tellGitHub("GITHUB_STEP_SUMMARY", `Failed: ${message}`);
  process.exitCode = 1;
});
