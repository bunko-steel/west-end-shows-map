# West End shows map

A vintage-playbill map of London's West End. `web/` is a React + Vite site,
`scraper/` holds Node scripts that write the JSON in `data/`.

## Commands (from the repo root)

- `npm install`
- `npm run dev -w web`: run the site
- `npm run lint -w web` and `npm run build -w web`: both must pass
- `npm run test:layout -w web`: Playwright checks at 11 window sizes, about a
  minute. Screenshots land in `web/tests/screenshots/` (git-ignored). Look at
  them: passing checks don't show ugly overlaps. The first time, run
  `npx playwright install --no-shell chromium webkit` in `web/`.
- `npm run fetch-map-data -w scraper`, **then** `npm run fetch-tube-data -w scraper`
- `npm run social-preview -w web`: remake the sharing image (needs `dev` running)

## Map coverage rule

The visible area must always sit inside the map data: on load, resize, pan and
zoom. `constrainView()` in `web/src/map/camera.js` enforces it, and every view
goes through `createMapCamera.js`. Never call d3's `zoom.transform` elsewhere,
because d3 doesn't apply its own limits to it.

- World units are metres. Scale is pixels per metre.
- Resizing works from the view the visitor last chose, not the adjusted one.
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

## Folders

- `web/src/` is grouped by feature: `map/`, `drawer/`, `ticket/`, `theme/`, and
  `shared/` for things used by more than one. CSS sits beside its component.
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
