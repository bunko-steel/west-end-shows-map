# The West End

An illustrated, interactive map of London's West End that shows what's on at 42 theatres.

**[Open the map](https://west-end-shows-map-web.vercel.app)**

![The map in its Opening Night style, with the Lyceum Theatre chosen and its ticket open](docs/opening-night.webp)

- Choose a theatre to see what's on, on a ticket.
- Search for a show, theatre or tube station. Typos and old theatre names work too.
- Show only musicals, plays or other productions, or let **Surprise me** pick.
- Switch between six map styles.
- Pull the rope to open the Explore drawer.

Built with React, Vite and D3, with the map drawn on canvas and a set of Node.js scripts to collect the data.

## Where the data comes from

```mermaid
flowchart LR
    W[Wikipedia and Wikidata] -->|every week| S[Read and check<br/>the listings]
    S -->|pull request| R{Approved<br/>by hand}
    R --> D[(JSON files)]
    O[OpenStreetMap] -->|when needed| M[Clean and<br/>shrink the map]
    M --> D
    D --> V[Website]
```

The website never contacts Wikipedia itself. A weekly GitHub Actions job reads each theatre's page and opens a pull request if anything has changed, so a bad edit or a misread page can't go straight to visitors.

Sources can also disagree. Wikidata has listed _Harry Potter and the Cursed Child_, a play, as a musical. A show is therefore only labelled as a musical, play or opera when two sources agree and none disagrees. The rest are settled by hand.

## The rope

The rope on the Explore drawer is a small physics simulation, written from scratch. It is a chain of 12 points, and each step of the simulation does two things before the cord is drawn.

![Three steps: move each point by its old speed plus gravity, pull neighbouring points back to the right distance, then draw a twisted cord through them](docs/rope.svg)

### 1. Move each point

The method is called **Verlet integration**. It doesn't store a speed for each point. It remembers where the point was one step ago, and the difference between the two positions acts as the speed:

```math
\mathbf{x}_{\text{next}} = \mathbf{x} + d\,(\mathbf{x} - \mathbf{x}_{\text{previous}}) + \mathbf{g}\,\Delta t^2
```

Here $\mathbf{g}$ is gravity, $\Delta t$ is 1/60 of a second, and $d = 0.95$ removes a little speed each step so that the rope settles.

This suits a rope because the next stage moves the points directly. Their speeds then correct themselves, with nothing else to update.

### 2. Fix the distances

After moving, neighbouring points are no longer the right distance apart. For two neighbours $\mathbf{a}$ and $\mathbf{b}$ that should be $L$ apart, each takes half of the correction:

```math
\boldsymbol{\delta} = \mathbf{b} - \mathbf{a}, \qquad
\mathbf{c} = \frac{1}{2}\,\frac{\lVert\boldsymbol{\delta}\rVert - L}{\lVert\boldsymbol{\delta}\rVert}\,\boldsymbol{\delta}, \qquad
\mathbf{a} \leftarrow \mathbf{a} + \mathbf{c}, \quad
\mathbf{b} \leftarrow \mathbf{b} - \mathbf{c}
```

The first point is fixed to the ring and never moves. While you pull the rope, the last point is held by the cursor.

Fixing one pair disturbs the next, so the whole chain is corrected 10 times per step. The errors shrink with each pass, and the rope looks solid instead of elastic.

With only that rule, the rope could fold flat like a chain. A thick cord can't, so every point is also kept a minimum distance from the next but one:

```math
\lVert \mathbf{x}_{i+2} - \mathbf{x}_i \rVert \;\geq\; 0.93 \times 2L
```

This limits the bend at each point to about 43°, which gives curves instead of kinks.

### 3. Draw the cord

Straight lines between 12 points would look jagged, so they are joined by a **Catmull–Rom spline**, a smooth curve that passes through every point. Between $\mathbf{p}_1$ and $\mathbf{p}_2$, with $t$ going from 0 to 1:

```math
\mathbf{C}(t) = \tfrac{1}{2}\left[\,2\mathbf{p}_1 + (\mathbf{p}_2 - \mathbf{p}_0)\,t + (2\mathbf{p}_0 - 5\mathbf{p}_1 + 4\mathbf{p}_2 - \mathbf{p}_3)\,t^2 + (3\mathbf{p}_1 - \mathbf{p}_0 - 3\mathbf{p}_2 + \mathbf{p}_3)\,t^3\right]
```

The dark lines of the twist are then placed at equal distances along the curve and drawn across it, so the pattern bends with the rope.

### Keeping it smooth

- **Equal steps.** The physics always moves in steps of 1/60 of a second, so the rope behaves the same on a 60 Hz and a 120 Hz screen.
- **No React while it moves.** Each frame updates the drawing directly, instead of asking React to compare the page 60 times a second.
- **It sleeps.** Once nothing has moved for 20 steps, the animation stops until the rope is touched or the drawer moves.

## Drawing the map

There are no map images behind the six styles. Code draws all of them from the same street, park and river data.

![The six map styles: Opening Night, Matinée, Paper Theatre, Burgundy and Gold, Royal Blue, and Red and Ink](docs/styles.webp)

Paper grain, trees and layered water are too slow to redraw on every frame. The map is therefore cut into square tiles, which a **web worker** draws in the background. While you drag or zoom, the page only moves finished tiles. When you stop, it draws sharp ones for the new zoom level and fades them in. A small overview of the whole map lies underneath, so a gap looks soft for a moment instead of blank.

Random details, such as the trees, are calculated from their position on the map. They come out the same every time, so they don't jump when a tile is redrawn.

The edge of the map must never show, whatever the shape of the window. For a window of $w \times h$ pixels and a map of $W \times H$ metres, the smallest zoom allowed is:

```math
k_{\min} = \max\left(\frac{w}{W},\; \frac{h}{H}\right)
```

## Running it

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
npm run dev -w web
```

Then open the address it prints, usually http://localhost:5173.

| Command                      | What it does              |
| ---------------------------- | ------------------------- |
| `npm run build -w web`       | Builds the finished site  |
| `npm run test:layout -w web` | Runs the browser tests    |
| `npm run scrape -w scraper`  | Updates the show listings |

## Finding your way around

`web/` is the site, `scraper/` collects the data, and `data/` is what they share. The most interesting files are:

- [`ropePhysics.js`](web/src/drawer/ropePhysics.js) and [`ropeShape.js`](web/src/drawer/ropeShape.js): the simulation and the drawing described above
- [`mapPainter.js`](web/src/map/mapPainter.js): keeps, moves and replaces the map tiles
- [`labelLayout.js`](web/src/map/labelLayout.js): fits in as many theatre names as it can without overlaps
- [`productionType.js`](scraper/lib/productionType.js): decides whether a show is a musical, play or something else
- [`web/src/theme/`](web/src/theme): one folder for each map style

<details>
<summary><b>Looking after the weekly listings</b></summary>

<br>

The job runs every Monday at 04:37 UTC. To run it at another time, go to **Actions > Weekly listings > Run workflow**.

- Nothing changes on the site until its pull request is merged.
- If last week's pull request is still open, it is updated. Don't add commits to its branch.
- If only the date would change, there is no pull request, unless the date on the site is over 4 weeks old.
- A theatre that can't be read keeps its last good entry.
- If the results look broken, such as more than a quarter of the shows disappearing at once, the job stops. If the change is real, run `npm run scrape -w scraper -- --accept-big-changes` and commit the result.
- GitHub pauses scheduled jobs in public repositories after 60 days without activity. The same page has a button to turn it back on.

</details>

## Credits

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- Listings come from [Wikipedia](https://en.wikipedia.org) and [Wikidata](https://www.wikidata.org).
- Theatre photos are from Wikimedia Commons, each under its own licence, listed on the [credits page](https://west-end-shows-map-web.vercel.app/credits.html). Photos under CC BY-SA, including the resized copies in `data/photos/`, stay under CC BY-SA. The Lyceum photo above is by Matt Brown, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/).
