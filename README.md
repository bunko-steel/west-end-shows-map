# west-end-shows-map

## TODO list
* There are still many disconnected roads - render even smaller roads, maybe?
* Currently description of theatre is just a small pop-up in the corner, think of smth more creative
* Is it possible to add art/music/images?
* Is it possible to render some landmark building to get rid of blank spaces in map? Tube stations
* Label some areas to give context of where we are
* Theatre description - not sure what to do with but currently its boring

### Done
* Colour in the big roads instead of rendering the two "borders" of the roads
* Change up the colour scheme as well, something more Playbill themed?
* If smaller window expanded to a wider window then unrendered parts of map appear instead of adjusting
* When zoomed out labels are too small - cant really tell where anything is
* More zooming should be allowed
* A search function

## Running it

```
npm install
npm run dev -w web
```

`web/` is the site, `scraper/` collects the data, and `data/` is what they share.
Other commands and the project's rules are in [CLAUDE.md](CLAUDE.md).

## Weekly listings

Every Monday at 04:37 UTC, a GitHub Actions job reads what each theatre is showing
from Wikipedia. If anything changed, it opens a pull request called "Update the show
listings", with a link to every theatre's page. **Nothing changes on the site until it is
merged.**

- If last week's pull request is still open, it is updated. Don't add commits to its
  branch: the job rebuilds it, and stops if it finds someone else's work there.
- If only the date would change, there is no pull request, unless the date on the site
  is over 4 weeks old.
- A theatre that can't be read keeps its last good entry, and the pull request says so.
- If the results look broken, such as more than a quarter of the shows disappearing at
  once, the job fails and changes nothing. If the change turns out to be real, run
  `npm run scrape -w scraper -- --accept-big-changes` and commit the result yourself.
- To run it now: **Actions > Weekly listings > Run workflow**.
- GitHub turns off scheduled jobs in a public repository after 60 days without activity.
  The same page then has a button to turn it back on.

## Map styles

The map has six illustrated styles: Opening Night (the default), Matinée, Paper
Theatre, Burgundy and Gold, Royal Blue, and Red and Ink. Code draws all of them from
the same OpenStreetMap data, with no picture files.

Each style is a small folder in `web/src/theme/` with three files:

- `theme.js`: its colours and title font
- `look.css`: the title, drawer, rope, theatre icons and ticket
- `mapStyle.js`: how to draw the map, using shared tools for paper grain, river bands,
  trees, dots and so on (`web/src/map/drawing/`)

To add one, copy a folder, change those files, list it in `themes.js` and
`mapStyles.js`, then run `npm run theme-previews -w web` for its little picture in the
switcher.

To stay smooth, the map is drawn in square tiles in the background and kept. Dragging
and zooming only move the finished tiles, and the map sharpens when you stop.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
Theatre photos are from Wikimedia Commons, each under its own licence: see the
site's credits page or `data/photos.json`. Photos under CC BY-SA, including the
resized copies in `data/photos/`, stay under CC BY-SA.

Link: https://west-end-shows-map-web.vercel.app


-------

## Things I've learnt personally (writing here so I don't forget):

- How to use an API (and what it is)
- Colour schemes
- Scrapers
- The goddamn rope of doom - and its still a weirdo rope lol
