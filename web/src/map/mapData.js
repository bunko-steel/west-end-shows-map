/**
 * Loads the street map and tube data. They are separate files, not part of the
 * main JavaScript, so the page appears first and the map can be retried alone.
 */

import { useCallback, useEffect, useState } from "react";
import mapDataUrl from "../../../data/mapData.json?url";
import tubeDataUrl from "../../../data/tubeData.json?url";
import { unpackShape } from "./projection";
import { placeStations } from "./stationLines";

async function loadFile(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.arrayBuffer();
}

/** The files go to the worker as they are, which reads the big one itself. */
async function loadMapData() {
  const [map, tube] = await Promise.all([
    loadFile(mapDataUrl),
    loadFile(tubeDataUrl),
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

  const fail = useCallback((error) => {
    console.error("Could not load the map:", error);
    setState(FAILED);
  }, []);

  useEffect(() => {
    let isCurrent = true;
    loadMapData().then(
      (data) => isCurrent && setState({ status: "ready", data }),
      (error) => isCurrent && fail(error)
    );
    return () => {
      isCurrent = false;
    };
  }, [attempt, fail]);

  const retry = useCallback(() => {
    setState(LOADING);
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, retry, fail };
}
