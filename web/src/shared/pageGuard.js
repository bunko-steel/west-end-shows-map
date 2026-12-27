/**
 * Looks after the page when the site's own files don't arrive. It can't be one
 * of those files, so the build copies it into each HTML page (vite.config.js)
 * and the rest of the site finds it at window.pageGuard.
 *
 *   - Until the app starts, it retries stylesheets, and says so if the page is
 *     slow or can't load, with a button to try again.
 *   - After a new version of the site has replaced the files this page needs, it
 *     reloads the page. Once: it can never go round in circles.
 */
(() => {
  const STALL_MS = 7000; // with nothing arriving. Twice this, and it has failed
  const TICK_MS = 250;
  const CHECK_MS = 3000; // for asking whether there is a new version
  const RELOAD_KEY = "west-end-reloaded";
  const RELOAD_GAP_MS = 10 * 60 * 1000; // before another automatic reload
  const SLOW = "This is taking longer than usual.";

  let isStarted = false;
  let hasFailed = false;
  let note = null;

  /* ---- A new version of the site ---- */

  // The main script's name changes whenever anything it leads to does.
  const getVersion = (page) =>
    [...page.querySelectorAll('script[type="module"][src]')]
      .map((script) => script.getAttribute("src"))
      .join();

  const isNewVersionOut = async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CHECK_MS);
    try {
      const response = await fetch(location.pathname, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) return false;
      const html = await response.text();
      const latest = getVersion(new DOMParser().parseFromString(html, "text/html"));
      return latest !== "" && latest !== getVersion(document);
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  };

  /** Returns whether it is reloading. Not if it did so a short while ago. */
  const reloadOnce = () => {
    try {
      const last = Number(sessionStorage.getItem(RELOAD_KEY));
      if (Date.now() - last < RELOAD_GAP_MS) return false;
      sessionStorage.setItem(RELOAD_KEY, Date.now());
    } catch {
      return false; // with nowhere to note it down, it might never stop
    }
    location.reload();
    return true;
  };

  /**
   * For when a file is missing. isNeeded() is asked again after the check, in
   * case the page has recovered by then.
   */
  const reloadIfNew = async (isNeeded = () => true) => {
    if (!(await isNewVersionOut()) || !isNeeded()) return false;
    const isReloading = reloadOnce();
    if (isReloading) console.warn("There is a new version of the site: reloading.");
    return isReloading;
  };

  /* ---- Before the app starts ---- */

  /** Covers the page, so it needs no other styles. */
  const show = (text) => {
    if (!note) {
      note = document.createElement("div");
      note.className = "page-guard";
      note.innerHTML = `
        <style>
          .page-guard { position: fixed; inset: 0; z-index: 9; display: grid;
            place-content: center; justify-items: center; gap: 16px; padding: 24px;
            background: #10142b; color: #fff0cf; text-align: center;
            font: italic 600 20px/1.3 "Cormorant Garamond", Georgia, serif; }
          .page-guard p { margin: 0; }
          .page-guard button { min-height: 44px; padding: 0 18px; border: 0;
            border-radius: 8px; background: #ffcf6b; color: #2a1206; font: inherit;
            white-space: nowrap; cursor: pointer; }
          .page-guard button:focus-visible { outline: 3px solid #fff;
            outline-offset: 3px; }
        </style>
        <p role="status"></p><button type="button">Try again</button>`;
      note.querySelector("button").onclick = () => location.reload();
      document.body.append(note);
    }
    note.querySelector("p").textContent = text;
  };

  const fail = () => {
    hasFailed = true;
    clearInterval(timer);
    show(document.documentElement.dataset.failed);
  };

  // The page's own stylesheets, marked by the build. Themes add others later.
  const getStyles = () => [...document.querySelectorAll("link[data-page-style]")];

  /**
   * Google's fonts wait as "print", so that they never hold up the page. Safari
   * would stay blank if they were turned on while one of ours is still pending.
   */
  const turnOnFonts = () => {
    const fonts = document.querySelector("link[data-fonts]");
    const isPending = (link) => !link.sheet && link.media !== "print";
    if (fonts?.sheet && fonts.media === "print" && !getStyles().some(isPending)) {
      fonts.media = "all";
    }
  };

  let setStylesReady;
  const stylesReady = new Promise((resolve) => (setStylesReady = resolve));
  // Safari can run a script before the stylesheets have arrived. The map would
  // then measure an unstyled page and open at the wrong zoom.
  const checkStyles = () => {
    // Only the retried ones: Safari loads a stylesheet again when this is set.
    const waiting = getStyles().filter((link) => link.media === "print");
    for (const link of waiting) if (link.sheet) link.media = "all";
    if (document.readyState === "loading") return; // more may follow
    turnOnFonts();
    if (getStyles().every((link) => link.sheet && !link.isBroken)) setStylesReady();
  };

  /** Asks again at a new address. Returns false if that has been tried. */
  const retryStyle = (link) => {
    if (link.dataset.pageStyle === "retry") return false;
    const next = link.cloneNode();
    next.dataset.pageStyle = "retry";
    next.href = `${link.getAttribute("href")}?retry`;
    // Both, because a pending stylesheet keeps the whole page blank, and the
    // message with it. In Safari that goes on even once it has been taken out.
    // checkStyles() turns the new one on.
    link.media = "print";
    next.media = "print";
    link.replaceWith(next);
    return true;
  };

  const handleError = async ({ target }) => {
    if (isStarted) return;
    const isStyle = target.matches?.("link[data-page-style]");
    if (!isStyle && !target.matches?.('script[type="module"]')) return;
    console.warn(`Page: ${target.href ?? target.src} could not load.`);
    if (isStyle) {
      target.isBroken = true;
      if (retryStyle(target)) return;
    }
    if (!(await reloadIfNew())) fail();
  };
  addEventListener("error", handleError, true);
  addEventListener("load", checkStyles, true);

  let waited = 0;
  let stalls = 0;
  let last = performance.now();
  const handleStall = () => {
    stalls++;
    waited = 0;
    console.warn(`Page: nothing arrived for ${STALL_MS / 1000} seconds.`);
    if (stalls > 1) {
      reloadIfNew(() => !isStarted);
      fail();
      return;
    }
    getStyles().filter((link) => !link.sheet).forEach(retryStyle);
    setTimeout(turnOnFonts); // not yet, or Safari stays blank all the same
    show(SLOW);
  };
  const timer = setInterval(() => {
    const now = performance.now();
    waited += Math.min(now - last, 2 * TICK_MS); // not time spent asleep
    last = now;
    if (waited >= STALL_MS && document.body) handleStall();
  }, TICK_MS);
  try {
    new PerformanceObserver(() => (waited = 0)).observe({ type: "resource" });
  } catch {
    // An older browser: it waits the same time however much arrives.
  }

  window.pageGuard = {
    stylesReady,
    reloadIfNew,
    reloadOnce,
    /** The app couldn't start, or it stopped working. */
    fail,
    /** The app is about to appear. */
    started() {
      isStarted = true;
      turnOnFonts();
      clearInterval(timer);
      note?.remove();
      note = null;
      if (hasFailed) console.info("Page: the files arrived after all.");
    },
  };
  addEventListener("DOMContentLoaded", checkStyles);
})();
