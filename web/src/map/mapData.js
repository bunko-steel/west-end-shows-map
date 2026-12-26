/**
 * Loads the street map and tube data. They are separate files, not part of the
 * main JavaScript, so the page appears first and the map can be retried alone.
 */

import { useCallback, useEffect, useState } from "react";
import mapDataUrl from "../../../data/mapData.json?url";
import tubeDataUrl from "../../../data/tubeData.json?url";
import { unpackShape } from "./projection";
import { attachStationsToLines } from "./stationLabels";

async function loadJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.json();
}

async function loadMapData() {
  const [map, tube] = await Promise.all([
    loadJson(mapDataUrl),
    loadJson(tubeDataUrl),
  ]);

  const layers = {};
  for (const [name, shapes] of Object.entries(map.layers)) {
    layers[name] = shapes.map(unpackShape);
  }
  const tubeLines = tube.lines.map((line) => ({
    name: line.name,
    colour: line.colour,
    segments: line.segments.map(unpackShape),
  }));
  const stations = attachStationsToLines(tube.stations, tubeLines);

  return { layers, tubeLines, stations };
}

const LOADING = { status: "loading", data: null };

export function useMapData() {
  const [state, setState] = useState(LOADING);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    loadMapData().then(
      (data) => isCurrent && setState({ status: "ready", data }),
      (error) => {
        console.error("Could not load the map:", error);
        if (isCurrent) setState({ status: "failed", data: null });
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
