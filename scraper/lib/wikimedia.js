/**
 * The one place that talks to Wikipedia, Wikidata and Wikimedia Commons.
 *
 * Requests go one at a time with a pause between them. Ask for many titles in
 * one request (up to 50) instead of making many requests.
 */

const USER_AGENT =
  "theatre-map-data-script/1.0 (non-commercial; sequential requests) Node.js";
const PAUSE_MS = 2000;
const MAX_ATTEMPTS = 4;
const TITLES_PER_REQUEST = 50;

export const WIKIPEDIA = "https://en.wikipedia.org/w/api.php";
export const WIKIDATA = "https://www.wikidata.org/w/api.php";
export const COMMONS = "https://commons.wikimedia.org/w/api.php";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let queue = Promise.resolve();

async function request(url, attempt = 1) {
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (response.ok) return response;
  const canRetry = response.status === 429 || response.status >= 500;
  if (!canRetry || attempt >= MAX_ATTEMPTS) {
    throw new Error(`HTTP ${response.status} for ${url}`);
  }
  // Wikimedia says how long to wait when it is busy.
  const seconds = Number(response.headers.get("retry-after")) || 10 * attempt;
  console.log(`  HTTP ${response.status}. Trying again in ${seconds}s...`);
  await wait(seconds * 1000);
  return request(url, attempt + 1);
}

/** Queued, so requests stay sequential even if a caller forgets to wait. */
export function politeFetch(url) {
  const result = queue.then(() => request(url));
  queue = result.catch(() => {}).then(() => wait(PAUSE_MS));
  return result;
}

/** Calls a MediaWiki API and returns its JSON. */
export async function callApi(api, params) {
  const query = new URLSearchParams({
    format: "json",
    formatversion: "2",
    maxlag: "5",
    ...params,
  });
  for (let attempt = 1; ; attempt++) {
    const data = await (await politeFetch(`${api}?${query}`)).json();
    if (!data.error) return data;
    if (data.error.code !== "maxlag" || attempt >= MAX_ATTEMPTS) {
      throw new Error(`${data.error.code}: ${data.error.info}`);
    }
    await wait(5000 * attempt);
  }
}

function chunk(items, size) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Looks up pages by title, following redirects. Returns a Map from each title
 * asked for to its page, or to undefined if there is no such page.
 */
export async function fetchPages(api, titles, params) {
  const found = new Map();
  for (const batch of chunk([...new Set(titles)], TITLES_PER_REQUEST)) {
    const { query } = await callApi(api, {
      action: "query",
      titles: batch.join("|"),
      redirects: "1",
      ...params,
    });
    const renamed = new Map(
      [...(query.normalized ?? []), ...(query.redirects ?? [])].map((r) => [
        r.from,
        r.to,
      ])
    );
    const pages = new Map(query.pages.map((page) => [page.title, page]));
    for (const title of batch) {
      let current = title;
      while (renamed.has(current)) current = renamed.get(current);
      const page = pages.get(current);
      found.set(title, page?.missing ? undefined : page);
    }
  }
  return found;
}
