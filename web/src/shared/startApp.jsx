import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { loadStoredTheme } from "../theme/loadTheme";
import { ThemeProvider } from "../theme/ThemeProvider";
import "../index.css";

// Safari can run a script before our stylesheet has arrived. The map would
// then measure an unstyled page and open at the wrong zoom, so wait for it.
// Google's font stylesheet can be late: the page loads it without blocking.
function ownStylesLoaded() {
  const links = [...document.querySelectorAll('link[rel="stylesheet"]')];
  const pending = links.filter(
    (link) => link.href.startsWith(location.origin) && !link.sheet
  );
  return Promise.all(
    pending.map(
      (link) =>
        new Promise((resolve) => {
          link.addEventListener("load", resolve, { once: true });
          link.addEventListener("error", resolve, { once: true });
        })
    )
  );
}

/** Shows a page, once its styles are ready, in the visitor's chosen theme. */
export function startApp(page) {
  Promise.all([loadStoredTheme(), ownStylesLoaded()]).then(([theme]) => {
    createRoot(document.getElementById("root")).render(
      <StrictMode>
        <ThemeProvider initial={theme}>{page}</ThemeProvider>
      </StrictMode>
    );
  });
}
