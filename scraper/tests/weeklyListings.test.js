/**
 * Runs the real weekly script on made-up theatres in a temporary folder, with
 * Wikipedia replaced by fakeWikimedia.js. The real data files aren't used.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const here = (file) => fileURLToPath(new URL(file, import.meta.url));
const daysAgo = (days) => new Date(Date.now() - days * 864e5).toISOString();

const theatres = Array.from({ length: 20 }, (_, i) => ({
  id: `t${i}`,
  name: `Theatre ${i}`,
  wikipediaTitle: `Theatre ${i} (London)`,
}));
const page = (production) =>
  `{{Infobox venue\n| name = X\n| production = ${production}\n| url = y\n}}`;
const musical = (name) => page(`''[[${name} (musical)|${name}]]''`);
const listing = (i, showName = `Show ${i}`, type = "MUSICAL") => ({
  theatreId: `t${i}`,
  showName,
  type,
  status: null,
});

/**
 * Theatres 0 to 18 have a show and 19 has none. `pages` changes what Wikipedia
 * says, by theatre number. `age` is the live site's, in days.
 */
async function run({ pages = {}, age = 7, lastWeek } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "weekly-listings-"));
  const file = (name) => path.join(dir, name);
  const save = (name, value) => fs.writeFile(file(name), JSON.stringify(value));
  const wikipedia = theatres.map(({ wikipediaTitle }, i) => [
    wikipediaTitle,
    i in pages ? pages[i] : i === 19 ? page("") : musical(`Show ${i}`),
  ]);
  const shows = theatres.map((_, i) =>
    i === 19 ? listing(i, null, null) : listing(i)
  );
  await save("theatres.json", theatres);
  await save("showOverrides.json", { types: {}, statuses: {} });
  await save("shows.json", { lastUpdated: daysAgo(age), shows });
  await save("pages.json", Object.fromEntries(wikipedia));
  if (lastWeek) await save("last-week.json", { lastUpdated: daysAgo(7), shows: lastWeek(shows) });
  const before = await fs.readFile(file("shows.json"), "utf-8");

  const { code, log } = await new Promise((resolve) =>
    execFile(
      process.execPath,
      [
        ...["--import", new URL("fakeWikimedia.js", import.meta.url).href],
        here("../weeklyListings.js"),
        ...["--data", dir, "--out", dir],
        ...(lastWeek ? ["--last-week", file("last-week.json")] : []),
      ],
      {
        env: {
          ...process.env,
          FAKE_PAGES: file("pages.json"),
          GITHUB_OUTPUT: file("output"),
          GITHUB_STEP_SUMMARY: file("summary"),
        },
      },
      (error, stdout, stderr) =>
        resolve({ code: error?.code ?? 0, log: stdout + stderr })
    )
  );
  const read = (name) => fs.readFile(file(name), "utf-8").catch(() => null);
  const after = await read("shows.json");
  const result = {
    code,
    log,
    output: await read("output"),
    text: await read("pull-request.md"),
    isUntouched: after === before,
    ...JSON.parse(after),
  };
  await fs.rm(dir, { recursive: true });
  return result;
}

function assertPublished(result) {
  assert.equal(result.code, 0, result.log);
  assert.equal(result.output, "publish=true\n");
  assert.ok(Date.now() - Date.parse(result.lastUpdated) < 60000, "a new date");
}

function assertBroken(result, message) {
  assert.equal(result.code, 1, result.log);
  assert.match(result.log, message);
  assert.equal(result.output, null);
  assert.equal(result.text, null);
  assert.ok(result.isUntouched, "shows.json is untouched");
}

const gone = (count) =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [i, page("")]));

// At the same time, because each waits politely between its requests.
describe("the weekly listings", { concurrency: 8 }, () => {
  test("no changes: no pull request, and no new date", async () => {
    const result = await run();
    assert.equal(result.code, 0, result.log);
    assert.equal(result.output, "publish=false\n");
    assert.equal(result.text, null);
    assert.ok(result.isUntouched);
  });

  test("no changes, but the date is over 4 weeks old", async () => {
    assert.equal((await run({ age: 27.9 })).output, "publish=false\n");
    const result = await run({ age: 28.1 });
    assertPublished(result);
    assert.match(result.text, /No listings differ/);
  });

  test("a normal week: opened, closed, replaced and unconfirmed", async () => {
    const result = await run({
      pages: {
        0: page(""),
        1: musical("New One"),
        2: page("''[[Show 2 (play)|Show 2]]''"),
        3: page("''[[Mystery]]''"),
        4: page("Summer interim period"),
        19: musical("First Night"),
      },
    });
    assertPublished(result);
    const at = (i) => result.shows[i];
    assert.deepEqual(at(0), listing(0, null, null));
    assert.deepEqual(at(1), listing(1, "New One"));
    assert.deepEqual(at(3), listing(3, "Mystery", null));
    assert.deepEqual(at(5), listing(5));
    const { text } = result;
    assert.match(text, /### Opened \(1\)[^#]*Theatre 19[^#]*First Night/);
    assert.match(text, /### Closed \(2\)[^#]*Theatre 0[^#]*Theatre 4[^#]*interim/);
    assert.match(text, /### Changed to another show \(2\)[^#]*New One[^#]*Mystery/);
    assert.match(text, /details \(1\)[^#]*Show 2 \(musical\) \| Show 2 \(play\)/);
    assert.match(text, /### Unconfirmed production types \(1\)[^#]*Mystery/);
    assert.doesNotMatch(text, /### Kept old data/);
    for (const { wikipediaTitle } of theatres) {
      const name = wikipediaTitle.match(/\d+/)[0];
      assert.ok(text.includes(`wiki/Theatre_${name}_%28London%29)`), name);
    }
  });

  test("a failed theatre keeps its last good entry, and says so", async () => {
    const result = await run({
      pages: {
        0: null,
        1: "The page was blanked",
        2: page("''{{lang|fr|Oops}}''"),
        3: musical("New One"),
      },
    });
    assertPublished(result);
    assert.deepEqual(result.shows.slice(0, 3), [0, 1, 2].map((i) => listing(i)));
    assert.match(result.text, /### Kept old data \(3\)[^#]*Theatre 0[^#]*not found/);
    assert.match(result.log, /::warning::t0 kept/);
  });

  test("a failed theatre alone is no reason for a pull request", async () => {
    const result = await run({ pages: { 0: null } });
    assert.equal(result.output, "publish=false\n");
    assert.ok(result.isUntouched);
  });

  test("last week's open pull request is updated, and is the last good entry", async () => {
    const result = await run({
      pages: { 0: null },
      lastWeek: (shows) => [listing(0, "Newer"), ...shows.slice(1)],
    });
    assertPublished(result);
    assert.equal(result.shows[0].showName, "Newer");
    assert.match(result.text, /Changed to another show \(1\)[^#]*Newer/);
  });

  test("many shows gone at once: fails, up to a quarter passes", async () => {
    assertPublished(await run({ pages: gone(4) })); // of 19
    assertBroken(await run({ pages: gone(5) }), /5 of 19 shows disappeared/);
  });

  test("other broken results fail too", async () => {
    const all = (value) =>
      Object.fromEntries(theatres.map((_, i) => [i, value(i)]));
    const results = await Promise.all([
      run({ pages: all(() => null) }),
      run({ pages: all(() => musical("Same")) }),
      run({ pages: all((i) => page(`''[[Show ${i}]]''`)) }),
    ]);
    assertBroken(results[0], /20 of 20 theatres could not be read/);
    assertBroken(results[1], /19 of 19 shows were replaced/);
    assertBroken(results[2], /19 of 19 shows lost their type|18 of 19/);
  });

  test("words from Wikipedia can't notify people or make links", async () => {
    const { text } = await run({
      pages: { 0: page("''@someone (x)(y) `z` #1''") },
    });
    assert.ok(text.includes("@<!-- -->someone \\(x\\)\\(y\\) \\`z\\` #<!-- -->1"));
  });
});
