/** Waits for a theme's display font, so its lettering never changes shape. */

import { useEffect, useState } from "react";

const MOST_MS = 3000; // then show the text anyway, in whichever font there is

const settled = new Set();

function waitForStylesheet() {
  const link = document.querySelector("link[data-fonts]");
  // Its media is "print" until it has loaded: see shared/pageGuard.js.
  if (!link || link.media === "all") return Promise.resolve();
  return new Promise((resolve) => {
    link.addEventListener("load", resolve, { once: true });
    link.addEventListener("error", resolve, { once: true });
  });
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Resolves once the font can be used, or after a while without it. */
export async function whenFontReady(family, mostMs = MOST_MS) {
  if (settled.has(family)) return;
  const loading = waitForStylesheet()
    .then(() => document.fonts.load(`40px "${family}"`, "THE WEST END"))
    .catch(() => {}); // offline, for example
  await Promise.race([loading, wait(mostMs)]);
  settled.add(family);
}

/** Whether text in this font can be shown without it jumping later. */
export function useFontReady(family) {
  const [readyFamily, setReadyFamily] = useState(null);
  useEffect(() => {
    let isCurrent = true;
    whenFontReady(family).then(() => isCurrent && setReadyFamily(family));
    return () => {
      isCurrent = false;
    };
  }, [family]);
  return readyFamily === family;
}
