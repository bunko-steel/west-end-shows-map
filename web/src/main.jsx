import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.jsx";

// Safari can run this script before our stylesheet has arrived. The map would
// then measure an unstyled page and open at the wrong zoom, so wait for it.
// Google's font stylesheet can be late: index.html loads it without blocking.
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

ownStylesLoaded().then(() => {
  createRoot(document.getElementById("root")).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
});
