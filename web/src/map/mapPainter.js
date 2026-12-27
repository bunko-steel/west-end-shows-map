/**
 * Shows the drawn map: keeps finished tiles and moves them with the camera.
 *
 * THE CACHING RULE: nothing is drawn from scratch during a gesture. paint()
 * only copies finished tiles, moved or scaled. New ones are drawn elsewhere
 * (tileSource.js) and fade in as they arrive.
 *
 * A "layer" is the map at one scale, in one style, cut into tiles:
 *   overview  the whole map, small. It lies underneath, so an area that hasn't
 *             been drawn yet looks soft for a moment, never blank.
 *   shown     sharp, for the scale where the map last came to rest
 *   next      being drawn for the scale it is at now. It replaces `shown` once
 *             it covers the window, so its tiles never appear one by one.
 *
 * A tile that can't be drawn is left out, and the overview shows through. Only
 * when nothing at all can be drawn does the map count as failed. tileSource.js
 * decides that.
 */

import { createTileSource } from "./tileSource";
import { world } from "./projection";

export const TILE_SIZE = 512; // real pixels
const MAX_RATIO = 2; // real pixels per CSS pixel. More can't be seen, but costs
const MAX_CANVAS_PIXELS = 12e6;
const MAX_ASKED = 2; // tiles being drawn at once, so the order can still change
const SPARE_ROWS = 1; // tiles kept ready all round the window
const KEPT_ROWS = 2; // tiles further out than this are thrown away

// Small, but drawn as if zoomed in a little, so roads aren't too thick when it
// is enlarged.
const OVERVIEW = { k: 0.56, ratio: 0.5 };

const MOST_TILES = 90; // in one layer, before the far ones go

const REST_MS = 130; // the zoom counts as finished after this long
const LAYER_FADE_MS = 220;
const TILE_FADE_MS = 160;
const FAR_ZOOM = 2; // times. Past this, sharpen without waiting for a rest.

/** Real pixels per CSS pixel, less on dense screens and gigantic windows. */
export function getPixelRatio({ width, height, pixelRatio }) {
  const most = Math.sqrt(MAX_CANVAS_PIXELS / (width * height));
  return Math.min(pixelRatio, MAX_RATIO, most);
}

const getKey = (column, row) => `${column},${row}`;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {() => void} onReady - the first complete picture is on screen
 * @param {(step: string | null) => void} onFail - the map can't be drawn, and
 *   which step failed, or null once it is being tried again
 */
export function createMapPainter(canvas, { onReady, onFail }) {
  // Null while there is no memory for it, so it is asked for again each time.
  const getContext = () => canvas.getContext("2d", { alpha: false });
  let ctx = null;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let source = createTileSource({ onFail });
  let isLoaded = false;
  let isReady = false;
  let isDestroyed = false;
  let look = null; // { styleId, background, isTubeShown }
  let camera = null; // { view, size }
  let layers = { overview: null, shown: null, next: null };
  let fading = null; // the layer that `shown` is replacing
  let asked = 0;
  let frame = 0;
  let restTimer = 0;

  const makeLayer = (k, ratio) => ({
    k,
    ratio,
    look,
    tiles: new Map(), // "column,row" -> { image, arrivedAt }, { isAsked } or { isFailed }
    shownAt: 0,
  });

  const discard = (layer) => {
    if (!layer) return;
    layer.isDiscarded = true;
    for (const { image } of layer.tiles.values()) image?.close?.();
    layer.tiles.clear();
  };

  /** The tiles of a layer that the window shows, plus some rows around it. */
  const getRange = ({ k, ratio }, extra = 0) => {
    const { view, size } = camera;
    const metres = TILE_SIZE / (k * ratio);
    const last = (length) => Math.ceil(length / metres) - 1;
    const clamp = (value, max) => Math.min(Math.max(value, 0), max);
    const right = (size.width - view.x) / view.k;
    const bottom = (size.height - view.y) / view.k;
    return {
      left: clamp(Math.floor(-view.x / view.k / metres) - extra, last(world.width)),
      top: clamp(Math.floor(-view.y / view.k / metres) - extra, last(world.height)),
      right: clamp(Math.ceil(right / metres) - 1 + extra, last(world.width)),
      bottom: clamp(Math.ceil(bottom / metres) - 1 + extra, last(world.height)),
    };
  };

  /** Tiles still to ask for, those nearest the middle of the window first. */
  const findMissing = (layer, extra) => {
    if (!layer) return [];
    const range = getRange(layer, extra);
    const [midX, midY] = [(range.left + range.right) / 2, (range.top + range.bottom) / 2];
    const missing = [];
    for (let row = range.top; row <= range.bottom; row++) {
      for (let column = range.left; column <= range.right; column++) {
        if (layer.tiles.has(getKey(column, row))) continue;
        missing.push({
          layer,
          column,
          row,
          distance: Math.hypot(column - midX, row - midY),
        });
      }
    }
    return missing.sort((a, b) => a.distance - b.distance);
  };

  const everyTile = (layer, check) => {
    const range = getRange(layer);
    for (let row = range.top; row <= range.bottom; row++) {
      for (let column = range.left; column <= range.right; column++) {
        if (!check(layer.tiles.get(getKey(column, row)))) return false;
      }
    }
    return true;
  };
  const hidesAllBelow = (layer) => everyTile(layer, (tile) => tile?.image);
  /** Nothing more is coming, even if a tile failed. */
  const isComplete = (layer) =>
    everyTile(layer, (tile) => tile?.image || tile?.isFailed);
  const isEmpty = (layer) => everyTile(layer, (tile) => !tile?.image);

  /** What to draw next: the window, then the overview, then just outside. */
  const pickTile = () => {
    const { overview, shown, next } = layers;
    const everything = 99;
    const current = next ?? shown;
    // The old theme's overview isn't worth finishing.
    const isOld = overview && overview.look !== current?.look;
    return (
      findMissing(current, 0)[0] ??
      (isOld ? undefined : findMissing(overview, everything)[0]) ??
      findMissing(current, SPARE_ROWS)[0]
    );
  };

  const askForTiles = () => {
    while (isLoaded && camera && look && asked < MAX_ASKED) {
      const tile = pickTile();
      if (!tile) return;
      const { layer, column, row } = tile;
      const key = getKey(column, row);
      layer.tiles.set(key, { isAsked: true });
      asked++;
      const isWanted = () => !layer.isDiscarded && !isDestroyed;
      const request = {
        styleId: layer.look.styleId,
        isTubeShown: layer.look.isTubeShown,
        k: layer.k,
        ratio: layer.ratio,
        size: TILE_SIZE,
        column,
        row,
      };
      source
        .draw(request, isWanted)
        .then(
          (image) => {
            if (!isWanted()) image?.close?.();
            else layer.tiles.set(key, { image, arrivedAt: performance.now() });
            if (layer.tiles.size > MOST_TILES) throwAwayFarTiles(layer);
          },
          (error) => {
            console.warn(`Map: tile ${key} was left out.`, error);
            layer.tiles.set(key, { isFailed: true });
          }
        )
        .then(() => {
          asked--;
          if (isDestroyed) return;
          finishNext();
          requestPaint();
          askForTiles();
        });
    }
  };

  const isUpToDate = (layer) => layer?.look === look;

  /** Brings in the sharper layer once it covers the whole window. */
  const finishNext = () => {
    const { next, overview } = layers;
    if (!next || !isComplete(next)) return;
    // With no sharp tile at all, the overview has to be there instead.
    const isOverviewReady =
      isUpToDate(overview) && isComplete(overview) && !isEmpty(overview);
    if (isEmpty(next) && !isOverviewReady) return;
    discard(fading);
    fading = layers.shown;
    next.shownAt = performance.now();
    if (!fading) next.shownAt = -Infinity; // nothing to fade from
    layers = { ...layers, shown: next, next: null };
    // Not sooner: until now it lay under the old theme's map, which may have to
    // stay if the new one can't be drawn.
    if (!isUpToDate(overview)) {
      discard(overview);
      layers.overview = makeLayer(OVERVIEW.k, OVERVIEW.ratio);
    }
    if (!isReady) {
      isReady = true;
      paint();
      onReady();
    }
  };

  const throwAwayFarTiles = (layer) => {
    if (!layer) return;
    const range = getRange(layer, KEPT_ROWS);
    for (const [key, { image, isFailed }] of layer.tiles) {
      if (!image && !isFailed) continue;
      const [column, row] = key.split(",").map(Number);
      const isNear =
        column >= range.left &&
        column <= range.right &&
        row >= range.top &&
        row <= range.bottom;
      if (isNear) continue;
      image?.close?.();
      layer.tiles.delete(key);
    }
  };

  /** Starts drawing the map sharply for where the camera is now. */
  const sharpen = () => {
    if (!camera || !look) return;
    const { k } = camera.view;
    const ratio = getPixelRatio(camera.size);
    const isRight = (layer) =>
      layer && layer.k === k && layer.ratio === ratio && layer.look === look;
    if (isRight(layers.next)) return;
    discard(layers.next);
    layers.next = isRight(layers.shown) ? null : makeLayer(k, ratio);
    layers.overview ??= makeLayer(OVERVIEW.k, OVERVIEW.ratio);
    source.prune();
    askForTiles();
  };

  const fadeIn = (since, duration, now) =>
    reducedMotion.matches ? 1 : Math.min(Math.max((now - since) / duration, 0), 1);

  /** Copies a layer's tiles into place. Returns whether they hide all below. */
  const paintLayer = (layer, now) => {
    const { view } = camera;
    const ratio = getPixelRatio(camera.size);
    const layerAlpha = fadeIn(layer.shownAt, LAYER_FADE_MS, now);
    const metres = TILE_SIZE / (layer.k * layer.ratio);
    const [x, y] = [Math.round(view.x * ratio), Math.round(view.y * ratio)];
    // Whole pixels, with each tile ending where the next begins: no seams.
    const isExact = layer.k === view.k && layer.ratio === ratio;
    const place = (index) =>
      isExact ? index * TILE_SIZE : Math.round(index * metres * view.k * ratio);
    const range = getRange(layer);
    let isSolid = layerAlpha === 1;
    ctx.imageSmoothingEnabled = !isExact;
    for (let row = range.top; row <= range.bottom; row++) {
      for (let column = range.left; column <= range.right; column++) {
        const tile = layer.tiles.get(getKey(column, row));
        if (!tile?.image) {
          if (!tile?.isFailed) isSolid = false;
          continue;
        }
        // Tiles that were there when the layer appeared fade with it.
        const alpha =
          tile.arrivedAt > layer.shownAt
            ? fadeIn(tile.arrivedAt, TILE_FADE_MS, now)
            : 1;
        if (alpha < 1) isSolid = false;
        ctx.globalAlpha = alpha * layerAlpha;
        ctx.drawImage(
          tile.image,
          x + place(column),
          y + place(row),
          place(column + 1) - place(column),
          place(row + 1) - place(row)
        );
      }
    }
    ctx.globalAlpha = 1;
    return isSolid;
  };

  const paint = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    if (!camera || !look) return;
    ctx ??= getContext();
    if (!ctx) return;
    const { size } = camera;
    const ratio = getPixelRatio(size);
    const width = Math.round(size.width * ratio);
    const height = Math.round(size.height * ratio);
    // Setting the size, even to the same value, clears and reallocates it.
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;

    const now = performance.now();
    const { overview, shown } = layers;
    // From the top down, stopping at the first that hides everything else.
    const stack = [];
    for (const layer of [shown, fading, overview]) {
      if (!layer) continue;
      stack.unshift(layer);
      if (isSettled(layer, now)) break;
    }
    if (stack.length === 0 || !isSettled(stack[0], now)) {
      ctx.fillStyle = (shown?.look ?? look).background;
      ctx.fillRect(0, 0, width, height);
    }
    let isMoving = false;
    for (const layer of stack) {
      const isSolid = paintLayer(layer, now);
      if (layer === shown && isSolid) {
        discard(fading);
        fading = null;
      } else if (layer === shown) {
        isMoving = isFading(layer, now);
      }
    }
    if (isMoving) requestPaint();
  };

  const isFading = (layer, now) =>
    now - layer.shownAt < LAYER_FADE_MS ||
    [...layer.tiles.values()].some(
      ({ arrivedAt }) => arrivedAt && now - arrivedAt < TILE_FADE_MS
    );

  const isSettled = (layer, now) => hidesAllBelow(layer) && !isFading(layer, now);

  const requestPaint = () => {
    if (!frame) frame = requestAnimationFrame(paint);
  };

  const discardAll = () => {
    [fading, ...Object.values(layers)].forEach(discard);
    fading = null;
    layers = { overview: null, shown: null, next: null };
  };

  // The graphics chip was reset, after sleep for instance, and took the finished
  // tiles with it.
  const handleRestored = () => {
    console.warn("Map: the graphics memory was lost. Drawing it again.");
    discardAll();
    sharpen();
    requestPaint();
  };
  canvas.addEventListener("contextrestored", handleRestored);

  const waitForRest = () => {
    clearTimeout(restTimer);
    restTimer = setTimeout(() => {
      sharpen();
      throwAwayFarTiles(layers.shown);
    }, REST_MS);
  };

  return {
    /** Gets the two map files. */
    load(files) {
      source.load(files);
      isLoaded = true;
      sharpen();
      askForTiles();
    },

    /** Starts the drawing again from the beginning, keeping what is there. */
    retry() {
      for (const layer of Object.values(layers)) {
        for (const [key, { isFailed }] of layer?.tiles ?? []) {
          if (isFailed) layer.tiles.delete(key);
        }
      }
      onFail(null);
      source.restart();
      askForTiles();
    },

    /** Changes the theme or the tube lines, once the new map is drawn. */
    setLook(next) {
      look = next;
      sharpen();
      // Another theme may work where the last one didn't.
      if (source.isStuck()) this.retry();
      requestPaint();
    },

    /** Follows the camera. Called on every frame of a gesture. */
    follow(view, size) {
      const isResized =
        !camera || getPixelRatio(size) !== getPixelRatio(camera.size);
      const isZoomed = !camera || view.k !== camera.view.k;
      camera = { view, size };
      paint();
      const { shown, next } = layers;
      if (isResized && !shown) sharpen();
      const target = next ?? shown;
      const isFar =
        shown &&
        Math.abs(Math.log2(view.k / shown.k)) > Math.log2(FAR_ZOOM) &&
        !next;
      if (isFar) sharpen();
      else if (isZoomed || isResized || target?.k !== view.k) waitForRest();
      else askForTiles();
    },

    /** For the Playwright checks. */
    getState() {
      const { overview, shown, next } = layers;
      const count = (layer) => layer?.tiles.size ?? 0;
      return {
        isResting:
          Boolean(shown) &&
          !next &&
          !fading &&
          !frame &&
          asked === 0 &&
          shown.look === look &&
          shown.k === camera.view.k &&
          !pickTile(),
        styleId: shown?.look.styleId,
        background: (shown?.look ?? look).background,
        tiles: count(overview) + count(shown) + count(next) + count(fading),
        ratio: getPixelRatio(camera.size),
      };
    },

    destroy() {
      isDestroyed = true;
      cancelAnimationFrame(frame);
      clearTimeout(restTimer);
      canvas.removeEventListener("contextrestored", handleRestored);
      discardAll();
      source.destroy();
      source = null;
    },
  };
}
