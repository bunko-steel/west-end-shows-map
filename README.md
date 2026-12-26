# west-end-shows-map

## TODO list
* There are still many disconnected roads - render even smaller roads, maybe?
* Colour in the big roads instead of rendering the two "borders" of the roads
* Change up the colour scheme as well, something more Playbill themed?
* Currently description of theatre is just a small pop-up in the corner, think of smth more creative
* Is it possible to add art/music/images?
* Is it possible to render some landmark building to get rid of blank spaces in map? Tube stations
* Label some areas to give context of where we are
* Theatre description - not sure what to do with but currently its boring
* A search function

### Done
* If smaller window expanded to a wider window then unrendered parts of map appear instead of adjusting
* When zoomed out labels are too small - cant really tell where anything is
* More zooming should be allowed

## Running it

```
npm install
npm run dev -w web
```

`web/` is the site, `scraper/` collects the data, and `data/` is what they share.
Other commands and the project's rules are in [CLAUDE.md](CLAUDE.md).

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
