/**
 * Loads the street map and tube data. They are separate files, not part of the
 * main JavaScript, so the page appears first and the map can be retried alone.
 */

import { useCallback, useEffect, useState } from "react";
import mapDataUrl from "../../../data/mapData.json?url";
import tubeDataUrl from "../../../data/tubeData.json?url";
import { noteProgress, StallError, startStallTimer } from "../shared/stallTimer";
import { unpackShape } from "./projection";
import { placeStations } from "./stationLines";

const STALL_MS = 7000; // with nothing arriving
const RETRY_MS = 500;

/** Piece by piece, so that a slow download isn't mistaken for a stuck one. */
async function download(url, cache) {
  const controller = new AbortController();
  const stop = startStallTimer(STALL_MS, () =>
    controller.abort(new StallError(STALL_MS))
  );
  try {
    const response = await fetch(url, { cache, signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const reader = response.body.getReader();
    const pieces = [];
    for (;;) {
      noteProgress();
      const { done, value } = await reader.read();
      if (done) return await new Blob(pieces).arrayBuffer();
      pieces.push(value);
    }
  } finally {
    stop();
  }
}

async function loadFile(name, url) {
  let isLoaded = false;
  try {
    return await download(url, "default");
  } catch (error) {
    console.warn(`Map: ${name} could not load. Trying once more.`, error);
    window.pageGuard.reloadIfNew(() => !isLoaded);
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    const file = await download(url, "reload"); // not the browser's own copy
    isLoaded = true;
    return file;
  }
}

/** The files go to the worker as they are, which reads the big one itself. */
async function loadMapData() {
  const [map, tube] = await Promise.all([
    loadFile("the street data", mapDataUrl),
    loadFile("the tube data", tubeDataUrl),
  ]);
  const { lines, stations } = JSON.parse(new TextDecoder().decode(tube));
  const tubeLines = lines.map(({ name, segments }) => ({
    name,
    segments: segments.map(unpackShape),
  }));
  return { files: { map, tube }, stations: placeStations(stations, tubeLines) };
}

const LOADING = { status: "loading", data: null };
const FAILED = { status: "failed", data: null };

export function useMapData() {
  const [state, setState] = useState(LOADING);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    loadMapData().then(
      (data) => isCurrent && setState({ status: "ready", data }),
      (error) => {
        if (!isCurrent) return;
        console.error("Map: the data could not load.", error);
        setState(FAILED);
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setState(LOADING);
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, retry };
}
