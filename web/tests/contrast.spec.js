import { expect, test } from "@playwright/test";
import { themes } from "../src/theme/themes.js";
import { openCard, openDrawer, openMap, setTheme, showPlace, waitForMap } from "./helpers";

const parse = (hex) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** Contrast ratio as defined by WCAG, from 1 (none) to 21. */
function contrast(a, b) {
  const luminance = (hex) => {
    const [r, g, bl] = parse(hex).map((v) =>
      v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    );
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

/** The colour you see when `top` covers `below` with the given opacity. */
function mix(top, below, opacity) {
  const [t, b] = [parse(top), parse(below)];
  const channels = t.map((v, i) =>
    Math.round((v * opacity + b[i] * (1 - opacity)) * 255)
  );
  return `#${channels.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const difference = (a, b) =>
  Math.hypot(...parse(a).map((v, i) => v - parse(b)[i]));

const MAP_ROLES = ["land", "water", "park", "roadMain", "roadMinor"];

for (const [id, { label }] of Object.entries(themes)) {
  test(`${label}: colours are readable`, async () => {
    const { default: theme } = await import(`../src/theme/${id}/theme.js`);
    const c = theme.colors;
    const lowest = {};
    const expectAtLeast = (minimum, name, ratio) => {
      const kind = minimum === 4.5 ? "text" : "shapes";
      if (!(ratio >= lowest[kind]?.ratio)) lowest[kind] = { name, ratio };
      expect.soft(ratio, `${name} is ${ratio.toFixed(2)}`)
        .toBeGreaterThanOrEqual(minimum);
    };

    const text = [
      ["label", "labelOutline"],
      ["label", "land"],
      ["station", "labelOutline"],
      ["station", "land"],
      ["barText", "bar"],
      ["panelText", "panel"],
      ["buttonText", "button"],
      ["button", "panel"], // letters and outlined buttons in the panel
      ["paperText", "paper"],
      ["accent", "paper"],
      ["stripText", "strip"],
      ["posterInk", "accent"],
      ["chosenText", "chosen"],
    ];
    for (const [front, back] of text) {
      expectAtLeast(4.5, `${front} on ${back}`, contrast(c[front], c[back]));
    }
    // The poster's rays darken the accent towards the strip colour.
    expectAtLeast(
      4.5,
      "posterInk on the darkest rays",
      contrast(c.posterInk, mix(c.strip, c.accent, 0.5))
    );
    // The photo credit sits on 90% strip colour, whatever the photo is.
    for (const photo of ["#ffffff", "#000000"]) {
      expectAtLeast(
        4.5,
        `photo credit over ${photo}`,
        contrast(c.stripText, mix(c.strip, photo, 0.9))
      );
    }

    // A theatre has three: one of them must stand out from anything below it.
    for (const backdrop of MAP_ROLES) {
      const tones = [c.marker, c.markerWall, c.markerEdge];
      expectAtLeast(
        3,
        `theatre against ${backdrop}`,
        Math.max(...tones.map((tone) => contrast(tone, c[backdrop])))
      );
    }

    // Shapes drawn in two tones pass if either tone stands out.
    const twoTone = [
      ["focus", "focusHalo", [...MAP_ROLES, "panel", "paper", "bar"]],
      ["rope", "ropeEdge", ["land", "park", "water", "roadMain"]],
      ["chosen", "labelOutline", MAP_ROLES], // the label on the chosen place,
      ["ropeMetal", "ropeEdge", ["land", "park", "water", "bar", "roadMain"]],
      ["stripText", "strip", ["land", "paper", "park", "water"]], // close button
      ["bar", "barTrim", ["land"]],
      ["label", "labelOutline", MAP_ROLES], // theatre names
    ];
    for (const [inner, edge, backdrops] of twoTone) {
      for (const backdrop of backdrops) {
        expectAtLeast(
          3,
          `${inner} or ${edge} against ${backdrop}`,
          Math.max(
            contrast(c[inner], c[backdrop]),
            contrast(c[edge], c[backdrop])
          )
        );
      }
    }
    // The cord crosses the bar, so its own colour must stand out, or its edge.
    expectAtLeast(3, "rope against bar", Math.max(contrast(c.rope, c.bar), contrast(c.ropeEdge, c.bar)));
    expect.soft(contrast(c.rope, c.bar), "rope blends into bar").toBeGreaterThan(1.7);
    expectAtLeast(3, "marker against land", contrast(c.marker, c.land));
    expectAtLeast(3, "focus ring tones", contrast(c.focus, c.focusHalo));

    // Theatres are never the colour of anything beneath them. Streets, parks
    // and water may share one, because texture tells them apart too.
    for (const role of MAP_ROLES) {
      expect
        .soft(difference(c.marker, c[role]), `marker and ${role} look alike`)
        .toBeGreaterThan(0.15);
    }
    // Shown in the report: the closest call of each sort
    test.info().annotations.push({
      type: id,
      description: Object.entries(lowest)
        .map(([kind, l]) => `${kind}: ${l.name} ${l.ratio.toFixed(2)}`)
        .join("; "),
    });
  });
}

/**
 * The colours above are only the plain ones. This measures what is really on
 * screen, with every texture, gradient, fade and street, by photographing the
 * page three times: as it is, with see-through text, and with bright text that
 * shows where the letters are.
 */
async function measureText(page, selector) {
  const items = page.locator(selector);
  const inks = await items.evaluateAll((all) =>
    all.map((el) => {
      const style = getComputedStyle(el);
      return el instanceof SVGElement ? style.fill : style.color;
    })
  );
  const boxes = await items.evaluateAll((all) =>
    all.map((el) => el.getBoundingClientRect().toJSON())
  );
  const paintText = async (colour) => {
    const style = await page.addStyleTag({
      content: `${selector} {
        color: ${colour} !important;
        fill: ${colour} !important;
        text-decoration: none !important;
        text-shadow: none !important;
        transition: none !important;
      }`,
    });
    const shot = await page.screenshot();
    await style.evaluate((el) => el.remove());
    return shot.toString("base64");
  };
  // The title's glow is part of its background, but a brighter one would only
  // hide a fault, so it's measured without.
  const background = await paintText("transparent");
  const letters = await paintText("#ff00ff");
  return page.evaluate(measureShots, { background, letters, inks, boxes });
}

/** Runs in the page: the share of each text's pixels that are hard to read. */
async function measureShots({ background, letters, inks, boxes }) {
  const read = async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, image.width, image.height);
  };
  const luminance = (r, g, b) => {
    const [x, y, z] = [r, g, b].map((v) => {
      const value = v / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * x + 0.7152 * y + 0.0722 * z;
  };
  const [back, front] = await Promise.all([read(background), read(letters)]);
  const { width, height } = back;
  return boxes.flatMap((box, i) => {
    const [left, top] = [Math.max(0, box.left | 0), Math.max(0, box.top | 0)];
    const right = Math.min(width, Math.ceil(box.right));
    const bottom = Math.min(height, Math.ceil(box.bottom));
    const ink = luminance(...inks[i].match(/[\d.]+/g).slice(0, 3).map(Number));
    let total = 0;
    let poor = 0;
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const at = (y * width + x) * 4;
        const [r, g, b] = front.data.slice(at, at + 3);
        if (r < 190 || g > 90 || b < 190) continue; // not part of a letter
        const under = luminance(...back.data.slice(at, at + 3));
        const [dark, light] = [ink, under].sort((p, q) => p - q);
        total++;
        if ((light + 0.05) / (dark + 0.05) < 4.5) poor++;
      }
    }
    return total > 0 ? [{ total, poor }] : [];
  });
}

const PLACES = {
  "opening view": null,
  "Embankment, by the river": [{ x: 3750, y: 3500 }, 1.2],
  "St James's Park": [{ x: 3100, y: 4000 }, 0.5],
};

for (const [id, { label }] of Object.entries(themes)) {
  test(`${label}: text and theatres stand out from what is really behind them`, async ({
    page,
  }) => {
    test.setTimeout(60000);
    await setTheme(page, id);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1280, height: 800 });
    await openMap(page);

    const expectReadable = async (selector, where) => {
      const measured = await measureText(page, selector);
      expect(measured.length, `${where}: ${selector} found`).toBeGreaterThan(0);
      const total = measured.reduce((sum, { total }) => sum + total, 0);
      const poor = measured.reduce((sum, { poor }) => sum + poor, 0);
      expect
        .soft(poor / total, `${where}: ${selector}, share below 4.5:1`)
        .toBeLessThan(0.01);
    };

    for (const [where, view] of Object.entries(PLACES)) {
      if (view) await showPlace(page, ...view);
      await waitForMap(page);
      for (const selector of [
        ".theatre:not(.is-unlabelled) text, .theatre:not(.is-unlabelled) tspan",
        ".station:not(.is-unlabelled) text",
        ".map-title",
        ".map-credit, .map-credit a",
        ".drawer-bar",
      ]) {
        await expectReadable(selector, where);
      }

      // Theatres: around each one, whichever of its colours stands out most.
      const boxes = await page
        .locator(".theatre-marker .icon-wall")
        .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON()));
      const hidden = await page.addStyleTag({
        content: ".map-marks { visibility: hidden }",
      });
      const shot = (await page.screenshot()).toString("base64");
      await hidden.evaluate((el) => el.remove());
      const surroundings = await page.evaluate(
        async ([png, boxes]) => {
          const image = new Image();
          image.src = `data:image/png;base64,${png}`;
          await image.decode();
          const canvas = new OffscreenCanvas(image.width, image.height);
          const context = canvas.getContext("2d");
          context.drawImage(image, 0, 0);
          const toHex = (v) => v.toString(16).padStart(2, "0");
          return boxes
            .filter((b) => b.left > 340 && b.right < 880 && b.top > 90 && b.bottom < 760)
            .map((b) => {
              const { data } = context.getImageData(b.x - 3, b.y - 3, b.width + 6, b.height + 6);
              const colours = [];
              for (let i = 0; i < data.length; i += 4) {
                colours.push(`#${[...data.slice(i, i + 3)].map(toHex).join("")}`);
              }
              return colours;
            });
        },
        [shot, boxes]
      );
      expect(surroundings.length, `${where}: theatres to check`).toBeGreaterThan(0);
      const { default: theme } = await import(`../src/theme/${id}/theme.js`);
      const { marker, markerWall, markerEdge } = theme.colors;
      for (const colours of surroundings) {
        const poor = colours.filter(
          (behind) =>
            Math.max(
              ...[marker, markerWall, markerEdge].map((c) => contrast(c, behind))
            ) < 3
        );
        // The smoothed edges between black and white hold a few middling greys
        // that nothing stands out from.
        expect
          .soft(poor.length / colours.length, `${where}: theatre, share below 3:1`)
          .toBeLessThan(0.1);
      }
    }

    await openDrawer(page);
    await openCard(page);
    await expectReadable(".search-label, .place-title, .place-detail", "drawer");
    await expectReadable(".option-button, .option-switch, .palette-name", "drawer");
    await expectReadable(".chosen-label tspan", "chosen theatre");
    await expectReadable(".ticket-strip span", "ticket");
    await expectReadable(".ticket h2, .ticket-venue, .ticket-source", "ticket");
  });
}

// What the title is moved over: the busiest and the least like the land.
const BEHIND_TITLE = {
  "the river's edge": { x: 3750, y: 3500 },
  "St James's Park and its lake": { x: 3100, y: 4000 },
  "Waterloo Bridge": { x: 4050, y: 3050 },
  "Oxford Street": { x: 2700, y: 2600 },
};

for (const [id, { label }] of Object.entries(themes)) {
  test(`${label}: the title can be read wherever the map is`, async ({ page }) => {
    test.setTimeout(60000);
    await setTheme(page, id);
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const [width, height] of [[1440, 900], [390, 844], [844, 390]]) {
      await page.setViewportSize({ width, height });
      await openMap(page);
      const title = await page.locator(".map-title").boundingBox();
      const k = 1.2;
      const shift = {
        x: (width / 2 - title.x - title.width / 2) / k,
        y: (height / 2 - title.y - title.height / 2) / k,
      };
      for (const [name, { x, y }] of Object.entries(BEHIND_TITLE)) {
        await showPlace(page, { x: x + shift.x, y: y + shift.y }, k);
        await waitForMap(page);
        const [{ total, poor }] = await measureText(page, ".map-title");
        expect
          .soft(poor / total, `${width}x${height}, over ${name}: share below 4.5:1`)
          .toBeLessThan(0.01);
      }
    }
  });
}
