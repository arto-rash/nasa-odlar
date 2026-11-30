"use client";

import { useEffect } from "react";
import type { ForecastMap } from "@/lib/types";
import { useMap } from "./base-map";

/** Puts one forecast week on the "regions" source as feature state: expected
 *  detections per 1,000 km² ("fd"), read by RegionsLayer's forecast mode. */
export function ForecastStates({ data, sourceKey }: { data: ForecastMap | undefined; sourceKey?: unknown }) {
  const map = useMap();
  useEffect(() => {
    if (!map || !map.getSource("regions")) return;
    // (partner maps also draw their provinces from full-resolution tiles: see BorderTiles)
    const targets = [{ source: "regions" }, ...(map.getSource("region-borders") ? [{ source: "region-borders", sourceLayer: "provinces" }] : [])];
    for (const t of targets) map.removeFeatureState(t);
    for (const [id, expected, , area] of data?.values ?? []) {
      for (const t of targets) map.setFeatureState({ ...t, id }, { fd: area > 0 ? (expected / area) * 1000 : 0 });
    }
    return () => {
      for (const t of targets) if (map.getSource(t.source)) map.removeFeatureState(t);
    };
  }, [map, data, sourceKey]);
  return null;
}
