import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { loadFirstTheme } from "../theme/loadTheme";
import { ThemeProvider } from "../theme/ThemeProvider";
import "../index.css";

/**
 * Shows a page, once its styles are ready, in the visitor's chosen theme. Until
 * then, and if it can't, pageGuard.js tells the visitor what is happening.
 */
export async function startApp(page) {
  const guard = window.pageGuard;
  const fail = (error) => {
    console.error("Page: it could not start, or stopped working.", error);
    guard.fail();
  };
  try {
    const [theme] = await Promise.all([loadFirstTheme(), guard.stylesReady]);
    guard.started();
    const root = document.getElementById("root");
    createRoot(root, { onUncaughtError: fail }).render(
      <StrictMode>
        <ThemeProvider initial={theme}>{page}</ThemeProvider>
      </StrictMode>
    );
  } catch (error) {
    fail(error);
  }
}
