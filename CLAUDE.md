# West End shows map

A vintage-playbill map of London's West End, drawn by code in six illustrated
styles. `web/` is a React + Vite site,
`scraper/` holds Node scripts that write the JSON in `data/`.

## Git

Don't stage, commit, push or deploy. Leave every change uncommitted: the owner
reviews and commits it. Creating and switching branches is fine. The only exception is
the weekly job on GitHub, which commits to its own `weekly-listings` branch.

## Commands (from the repo root)

- `npm install`
- `npm run dev -w web`: run the site
- `npm run lint -w web` and `npm run build -w web`: both must pass
- `npm run test:layout -w web`: Playwright checks of the layout, drawer, search,
  filter, tickets, every theme, loading failures, contrast and photo credits. Several
  minutes: add a file name, such as `-- themes`, to run one part. The first time, run
  `npx playwright install --no-shell chromium webkit` in `web/`.
- `npm run check-photos -w web`: only the photo licences and credits, in seconds
- `npm run fetch-map-data -w scraper`, **then** `npm run fetch-tube-data -w scraper`
- `npm run scrape -w scraper`: update the shows, and list what changed
- `npm test -w scraper`: the weekly job's decisions, on made-up theatres, in seconds
- `npm run fetch-photos -w scraper`: save the photos listed in `photos.json`
- `npm run social-preview -w web`: remake the sharing image (needs `dev` running)
- `npm run theme-previews -w web`: remake the switcher's little maps (also needs `dev`)
- `npm run measure-frames -w web`: pan and zoom times for each theme. The top of
  `web/tests/measure-frames.js` says how to build first and read the numbers

## Screenshots

Take screenshots while you work, not only at the end, and use them to find and
fix anything cramped, dull or hard to read. Passing checks don't show ugliness.
They are for your own checking: don't show or list them in your summary.

## Temporary files and new tests

Put one-off scripts, screenshots, logs and test output in web/tests/tmp/, and delete
them when you finish. Never leave them anywhere else. Don't create new permanent test
files without asking the owner first. If a feature needs a lasting check, add a short one
to the existing test file that fits best, and mention it in the summary.

The Playwright suite still writes to `web/tests/screenshots/`, `results/` and `build/`,
which are git-ignored too. Delete what it leaves there as well.

## Map coverage rule

The visible area must always sit inside the map data: on load, resize, pan and
zoom. `constrainView()` in `web/src/map/camera.js` enforces it, and every view
goes through `createMapCamera.js`. Never call d3's `zoom.transform` elsewhere,
because d3 doesn't apply its own limits to it.

- World units are metres. Scale is pixels per metre.
- Resizing works from the view the visitor last chose, not the adjusted one.
- The opening view fits in all but the two Victoria theatres. Phones open closer in
  (`MIN_OPENING_SCALE`), with the outermost theatres off screen.
- An open ticket mustn't hide its theatre: `keepInSight()` moves the map just
  enough, and again after a resize, unless the visitor has panned away. Nor must an
  opening drawer, except on a phone, where it covers nearly everything.
- Camera changes never go through React state. They draw directly.
- Marker and label layout depends on scale only, so labels hold still in a pan.
  Only the chosen place's label may change sides or slide (`map/chosenSpot.js`), to
  stay on screen and clear of the title, drawer and ticket.
- Names on solid labels are centred by their visible letters (`map/labelText.js`),
  not by the font's text box, which is uneven. Never nudge one by hand.
- Theatres too close together are moved apart, with a line to the true spot. Never
  move one without it.

## Map drawing and caching

A web worker draws the map in square tiles (`map/drawing/`), and `mapPainter.js`
keeps them and moves them with the camera.

- **Nothing is drawn from scratch during a gesture.** Every frame only copies
  finished tiles. New ones are drawn in the worker once movement stops, and fade in.
- A small overview of the whole map lies underneath, so an undrawn area looks soft
  for a moment, never blank.
- Shadows, blur, grain, trees and patterns belong in tiles, never in the frame loop.
- Place every detail by its position on the map, never in the tile, and take
  randomness from `hash()` or `scatter()`. `Math.random()` would make it flicker.
- Anything that reaches past its own spot, like a shadow, must be drawn by the
  neighbouring tiles too, or a seam shows.
- Sizes are "design pixels" at the mock-ups' scale. `tile.js` explains how each
  kind grows with zoom.
- Limits on resolution and the number of tiles are at the top of `mapPainter.js`.
  They keep phones from running out of memory: measure before raising them.
- Only the active theme is downloaded and drawn. Its tiles are dropped on a change.

## Loading must always end

The map appears, or the visitor is told it couldn't load and can try again. It must
never load for ever. `web/tests/loading.spec.js` breaks each file in turn.

- Every step has a time limit in `shared/stallTimer.js`. It counts only time when
  nothing arrives, so slow connections aren't cut off, nor laptops that were asleep.
- `map/tileSource.js` draws in a worker, then in one new worker, then in the page,
  then gives up. No step is retried without end.
- Never import a failed module again from the same page or worker: browsers can
  remember the failure. A new worker or a reload forgets it.
- Never import anything in `map/drawing/worker.js` that a map style also uses. Safari
  18 would run the worker twice and the map would never appear. Playwright's Safari
  is newer and doesn't show this, so also try real Safari after changing the worker.
- One tile that can't be drawn is left out. It must not hide the others.
- A theme that can't load leaves the old map and theme in place.
- `shared/pageGuard.js` is copied into each HTML page, because it covers the time
  before our own files arrive. It must not import anything.
- If files are missing because a new version was deployed, only `pageGuard.js` may
  reload the page, and only once in ten minutes.
- "Try again" must restart whichever step failed. Theatres, search and tickets work
  throughout.
- Log each failure once, starting with `Map:`, `Theme:` or `Page:` and the step.
- `web/vercel.json` lets browsers keep `/assets/` for a year, because those names
  change with their contents. HTML pages must always be checked for a new version.

## Overpass (OpenStreetMap) rules

- One request at a time, through `scraper/lib/overpass.js`, which retries.
- Map data first: the tube script reads its bounds from `mapData.json`.
- If a fetch fails, keep the existing file and rerun later. Never invent geometry.
- Raw replies are kept in `scraper/.cache/`. When changing only the processing,
  add `-- --from-cache` to the command instead of asking the server again.
- Bridges over water are stored again in `bridgesMain` and `bridgesMinor`, because
  water is drawn over roads. Only roads tagged as bridges count, never tunnels.
- "Trunk" roads (OpenStreetMap's word for the biggest, such as Euston Road) count as
  main roads.
- Tube lines are bent slightly on purpose, so they run through their station
  markers (`scraper/lib/stationSnap.js`). They aren't survey-accurate there.
- OpenStreetMap's licence requires the credit at the bottom of the map. Keep it visible.
- `mapData.json` and `tubeData.json` hold packed coordinates. The packing is in
  `scraper/lib/geometry.js` and the unpacking in `web/src/map/projection.js`.
  Change both together.

## Shows and photos

- All Wikimedia requests go through `scraper/lib/wikimedia.js`, one at a time.
- A production type needs two sources that agree, and is never guessed from a
  title. Settle the rest in `data/showOverrides.json`, with a reason and source.
- Photos come only from Wikimedia Commons, and only public domain, CC0, CC BY or
  CC BY-SA. Look at each one: right theatre, and no posters, logos or
  recognisable people in prominent view. Choose fronts and stages, not ceilings.
  If unsure, leave it out, and the ticket shows its typographic design.
- `data/photos.json` is the only record of photos and credits. The rules are in
  `scraper/lib/photoRules.js`. Never hide the credit on the ticket.

## Weekly listings job

`.github/workflows/weekly-listings.yml` runs `scraper/weeklyListings.js`, then the
checks, then `.github/scripts/listings-pull-request.sh`.

- It must never push to `main` or merge. Only that script touches branches, and only it
  is given the token. Keep the permissions as they are, and use no personal tokens.
- Reading and judging the listings is shared with `npm run scrape`, in
  `scraper/lib/listings.js`. The limits for "broken" are there, with the reasons.
- A theatre page with no "production" line couldn't be read, and keeps its old entry. An
  empty line means no show.
- Wikipedia's words are untrusted: `scraper/lib/pullRequestText.js` escapes them.
- Pin every action to a full commit, with its version in a comment.
- Shows change weekly, so a test that names one must call `useSampleListings()`. Only
  `web/tests/listings.spec.js` checks the real ones, and it names none.

## Drawer, search and filter

- `drawer/drawerMotion.js` is the only thing that moves the drawer. The bar, ring
  and rope are one element below the panel, with the ring fixed to the middle of the
  bar's right-hand end. Never animate them separately.
- Former and alternative names are in `search/aliases.js`.
- Choosing a theatre that the filter has faded clears the filter and says so.

## Themes

Six, each a folder in `web/src/theme/`: `theme.js` (colours, display font, photo
tint), `look.css` (title, bar, rope, theatre icons, ticket) and `mapStyle.js`
(draws the map with the shared tools in `map/drawing/`).

**To add one:**

1. Copy a folder, and change its three files.
2. List it in `themes.js` and `mapStyles.js`. Nothing else should need to change: if
   it does, extend a shared tool instead of checking for a theme's name.
3. Run `npm run theme-previews -w web`, then the `themes` and `contrast` tests, which
   pick it up by themselves.

- The default is Opening Night. Only a visitor's own choice is saved, and a saved
  theme that no longer exists opens the default.
- Every colour has one job, listed in `themes.js`. Don't reuse a role for something
  else: add a role.
- Theatres stand out first, then the river and parks, then main streets. Minor
  streets and stations stay quiet.
- The title always has a clear area that suits the theme, such as a fade, torn paper
  or a plate. No street or name may run through it.
- `--title` may only be readable on that plate, so don't use it elsewhere.
- Text needs 4.5:1 contrast. Markers, controls and focus rings need 3:1.
  `web/tests/contrast.spec.js` measures the colours and the real pixels on screen.
- Tube lines are off until asked for. They keep their official colours, with an edge
  to suit each theme (`drawTube`).
- `design_reference/` holds the mock-ups, if you have them. Never import from it.

## Folders

- `web/src/` is grouped by feature: `map/`, `drawer/`, `search/`, `filter/`,
  `ticket/`, `theme/`, `credits/` (its own page), and `shared/` for things used by
  more than one. CSS sits beside its component.
- Vercel's root directory is `web/` (set in its dashboard). The site still
  imports from `../data`, so keep that folder where it is.
- `mapStyle.js` files are only for the worker: don't import them on the page.
- Import only `bounds` from `mapData.json`. Everything else in it is loaded at
  runtime by `mapData.js`, or it would end up in the main bundle.

## Design standards

- Few alignment lines: use `--gutter` and `--frame-inset`
- Real title, description, social tags and preview image
- Shades of one colour share a hue
- Button labels stay on one line
- Eased gradients
- Slashed zeros in code-style fonts
- Overlapping elements fade as one group
- Highlights stand out clearly
- Use the variables in `index.css` and `theme/themes.js`, not one-off values
- Visible keyboard focus rings
- Nothing scrolls sideways
- No thin or small text: 12px minimum, and weight 600 for Cormorant Garamond
- Urgency is said in words, not only colour
- Full-screen sections use `svh`
- Shadows are tinted (`--shadow`), never plain black
- Opening quotation marks hang
