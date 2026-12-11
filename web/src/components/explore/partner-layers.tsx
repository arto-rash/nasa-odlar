"use client";

import type { FeatureCollection } from "geojson";
import type { MapMouseEvent } from "maplibre-gl";
import { useEffect, useMemo } from "react";
import { useMap, useMapTheme } from "@/components/map/base-map";
import { useGeoJson, useLayer } from "@/components/map/layers";
import type { ExcludedZone, PickedHotspot } from "./scope";

/** Partner maps only (see scope.tsx): odlar.app's Explore never renders these. */

function circle(lon: number, lat: number, km: number, n = 64): [number, number][] {
  const dLat = km / 111;
  const dLon = km / (111 * Math.cos((lat * Math.PI) / 180));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return [lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)];
  });
}

/** Reviewed false positives: a dashed circle where detections are taken out of the record. */
export function ExcludedZonesLayer({ zones }: { zones: ExcludedZone[] }) {
  const theme = useMapTheme();
  const fc = useMemo<FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: zones.map((z) => ({
        type: "Feature",
        geometry: { type: "Polygon", coordinates: [circle(z.lon, z.lat, z.radius_km)] },
        properties: { id: z.id, day: z.scope === "day" ? 1 : 0 },
      })),
    }),
    [zones],
  );
  useGeoJson("excluded-zones", fc);
  const ink = theme === "light" ? "#3f4a52" : "#c9d3da";
  useLayer({ id: "excluded-zones-fill", type: "fill", source: "excluded-zones", paint: { "fill-color": ink, "fill-opacity": 0.08 } });
  useLayer({
    id: "excluded-zones-line",
    type: "line",
    source: "excluded-zones",
    paint: { "line-color": ink, "line-width": 1.4, "line-dasharray": [2, 1.5], "line-opacity": 0.85 },
  });
  return null;
}

/** A click on a detection (the nearest within a few pixels) hands it to ``onPick``. */
export function HotspotPicker({ onPick }: { onPick: (h: PickedHotspot) => void }) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    const click = (e: MapMouseEvent) => {
      if (!map.getLayer("hotspots-core")) return;
      const r = 7;
      const hits = map.queryRenderedFeatures(
        [
          [e.point.x - r, e.point.y - r],
          [e.point.x + r, e.point.y + r],
        ],
        { layers: ["hotspots-core"] },
      );
      let best: (typeof hits)[number] | null = null;
      let bestD = Infinity;
      for (const f of hits) {
        if (f.geometry.type !== "Point" || !f.properties?.d) continue;
        const p = map.project(f.geometry.coordinates as [number, number]);
        const d = Math.hypot(p.x - e.point.x, p.y - e.point.y);
        if (d < bestD) {
          best = f;
          bestD = d;
        }
      }
      if (!best || best.geometry.type !== "Point") return;
      const [lon, lat] = best.geometry.coordinates as [number, number];
      onPick({ lon, lat, sensor: best.properties.s, frp: Number(best.properties.f) || 0, date: String(best.properties.d) });
    };
    map.on("click", click);
    return () => {
      map.off("click", click);
    };
  }, [map, onPick]);
  return null;
}
