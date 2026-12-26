/**
 * The one place that talks to Overpass (OpenStreetMap's query API).
 *
 * Overpass is a free shared server, so callers must `await` each query before
 * starting the next. Never wrap these calls in Promise.all.
 */

import fs from "fs/promises";

const OVERPASS_URL = "https://overpass.private.coffee/api/interpreter";
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);
const MAX_ATTEMPTS = 4;
const CACHE_DIR = new URL("../.cache/", import.meta.url);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function requestOnce(query) {
  const response = await fetch(OVERPASS_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "*/*",
      "User-Agent": "osm-map-data-fetch/1.0",
    },
    body: `data=${encodeURIComponent(query)}`,
  });

  if (!response.ok) {
    const error = new Error(`HTTP ${response.status}`);
    error.retryable = RETRYABLE_STATUSES.has(response.status);
    if (!error.retryable) error.message += `: ${await response.text()}`;
    throw error;
  }

  const data = await response.json();
  // Overpass can time out halfway and still answer 200 with partial data.
  // The only sign is this "remark" field, so treat it as a failure.
  if (data.remark?.includes("error")) {
    throw Object.assign(new Error(data.remark), { retryable: true });
  }
  return data;
}

async function requestWithRetries(query) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await requestOnce(query);
    } catch (error) {
      // Network errors have no `retryable` flag and are worth another go.
      if (error.retryable === false || attempt >= MAX_ATTEMPTS) throw error;
      const seconds = 15 * attempt; // 15s, 30s, 45s
      console.log(
        `  Overpass request failed (${error.message}). ` +
          `Retrying in ${seconds}s (attempt ${attempt + 1}/${MAX_ATTEMPTS})...`
      );
      await wait(seconds * 1000);
    }
  }
}

/**
 * Runs a query and saves the raw reply in scraper/.cache (git-ignored).
 * Run a script with --from-cache to reprocess that reply without a request.
 */
export async function runOverpassQuery(name, query) {
  const cacheFile = new URL(`${name}.json`, CACHE_DIR);

  if (process.argv.includes("--from-cache")) {
    const cached = JSON.parse(await fs.readFile(cacheFile, "utf-8"));
    // Replies are only valid for the query (and so the bounds) they came from.
    if (cached.query !== query) {
      throw new Error(`Cached "${name}" reply is for a different query`);
    }
    return cached.data;
  }

  const data = await requestWithRetries(query);
  await fs.mkdir(CACHE_DIR, { recursive: true });
  await fs.writeFile(cacheFile, JSON.stringify({ query, data }));
  return data;
}

/** Runs a script's main(). On failure, says what to do; output is untouched. */
export async function runFetchScript(main, npmScript) {
  try {
    await main();
  } catch (error) {
    console.error(`\nFetch failed: ${error.message}`);
    console.error("The existing data file was kept. To try again, run:");
    console.error(`  npm run ${npmScript} -w scraper`);
    process.exitCode = 1;
  }
}
