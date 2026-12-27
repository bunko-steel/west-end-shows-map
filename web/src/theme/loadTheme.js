import { withStallLimit } from "../shared/stallTimer";
import { defaultThemeId, themes } from "./themes";

const STORAGE_KEY = "west-end-theme";
const STALL_MS = 5000; // with nothing arriving

/** The saved theme, or the default if there is none or it no longer exists. */
function readStoredThemeId() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored && Object.hasOwn(themes, stored) ? stored : defaultThemeId;
  } catch {
    return defaultThemeId;
  }
}

/** Only a choice is saved, so that a new default reaches everyone else. */
export function storeThemeId(id) {
  try {
    if (id) localStorage.setItem(STORAGE_KEY, id);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private browsing can block storage. The theme still works this visit.
  }
}

/** What is saved now, or null, to put back if a new choice can't be loaded. */
export function getStoredChoice() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Downloads a theme's colours and look.css. */
export async function loadTheme(id) {
  const { default: theme } = await withStallLimit(themes[id].load(), STALL_MS);
  return { id, theme };
}

/**
 * For startApp(): the theme has to be here before anything is shown. If the
 * visitor's own can't be loaded, another is better than no page at all. Their
 * choice stays saved for next time.
 */
export async function loadFirstTheme() {
  const wanted = [readStoredThemeId(), defaultThemeId, ...Object.keys(themes)];
  for (const id of [...new Set(wanted)].slice(0, 3)) {
    try {
      return await loadTheme(id);
    } catch (error) {
      console.error(`Theme: “${id}” could not load.`, error);
      const isLeaving = await window.pageGuard.reloadIfNew();
      if (isLeaving) return new Promise(() => {}); // the page is reloading
    }
  }
  throw new Error("No theme could load");
}
