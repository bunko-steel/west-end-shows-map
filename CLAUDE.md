# West End shows map

A vintage-playbill map of London's West End. `web/` is a React + Vite site,
`scraper/` holds Node scripts that write the JSON in `data/`.

## Git

Don't stage, commit, push or deploy. Leave every change uncommitted: the owner
reviews and commits it. Creating and switching branches is fine.

## Commands (from the repo root)

- `npm install`
- `npm run dev -w web`: run the site
- `npm run lint -w web` and `npm run build -w web`: both must pass
- `npm run test:layout -w web`: Playwright checks of the layout, drawer, search,
  filter, tickets, theme contrast and photo credits, a few minutes. The first time, run
  `npx playwright install --no-shell chromium webkit` in `web/`.
- `npm run check-photos -w web`: only the photo licences and credits, in seconds
- `npm run fetch-map-data -w scraper`, **then** `npm run fetch-tube-data -w scraper`
- `npm run scrape -w scraper`: update the shows, and list what changed
- `npm run fetch-photos -w scraper`: save the photos listed in `photos.json`
- `npm run social-preview -w web`: remake the sharing image (needs `dev` running)

## Screenshots

Take screenshots while you work, not only at the end, and use them to find and
fix anything cramped, dull or hard to read. Passing checks don't show ugliness.
They are for your own checking: don't show or list them in your summary. Keep
them in a git-ignored folder (`web/tests/screenshots/`), and delete temporary
ones when you finish.

## Map coverage rule

The visible area must always sit inside the map data: on load, resize, pan and
zoom. `constrainView()` in `web/src/map/camera.js` enforces it, and every view
goes through `createMapCamera.js`. Never call d3's `zoom.transform` elsewhere,
because d3 doesn't apply its own limits to it.

- World units are metres. Scale is pixels per metre.
- Resizing works from the view the visitor last chose, not the adjusted one.
- An open ticket mustn't hide its theatre: `keepInSight()` moves the map just
  enough, and again after a resize, unless the visitor has panned away.
- Camera changes never go through React state. They draw directly.
- Marker and label layout depends on scale only, so labels hold still in a pan.

## Overpass (OpenStreetMap) rules

- One request at a time, through `scraper/lib/overpass.js`, which retries.
- Map data first: the tube script reads its bounds from `mapData.json`.
- If a fetch fails, keep the existing file and rerun later. Never invent geometry.
- Raw replies are kept in `scraper/.cache/`. When changing only the processing,
  add `-- --from-cache` to the command instead of asking the server again.
- Tube lines are bent slightly on purpose, so they run through their station
  markers (`scraper/lib/stationSnap.js`). They aren't survey-accurate there.
- OpenStreetMap's licence requires the credit on the map's frame. Keep it visible.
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

## Drawer, search and filter

- `drawer/drawerMotion.js` is the only thing that moves the drawer. The bar, ring
  and rope are one element below the panel. Never animate them separately.
- Former and alternative names are in `search/aliases.js`.
- Choosing a theatre that the filter has faded clears the filter and says so.

## Themes

- Every colour in `web/src/theme/themes.js` has one job. Don't reuse a role for
  something else: add a role.
- Land and water stay calm. Strong colours are for markers, buttons and tickets.
- Text needs 4.5:1 contrast. Markers, controls and focus rings need 3:1.
  `web/tests/contrast.spec.js` measures them.
- Tube lines keep their official colours, with an edge in `tubeEdge`.

## Folders

- `web/src/` is grouped by feature: `map/`, `drawer/`, `search/`, `filter/`,
  `ticket/`, `theme/`, `credits/` (its own page), and `shared/` for things used by
  more than one. CSS sits beside its component.
- Vercel's root directory is `web/` (set in its dashboard). The site still
  imports from `../data`, so keep that folder where it is.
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
