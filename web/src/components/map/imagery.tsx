"use client";

import type { ExpressionSpecification, Map as MaplibreMap } from "maplibre-gl";
import { useEffect, useRef } from "react";
import { useMap } from "./base-map";

/** Cloud-free Sentinel-2 mosaic (EOX, free for non-commercial use): sharp to close zoom. */
const S2 = {
  tiles: ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg"],
  maxzoom: 14,
  attribution: '<a href="https://s2maps.eu" target="_blank" rel="noopener">Sentinel-2 cloudless</a> by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2024)',
};

/** NASA GIBS true colour for one day. Suomi NPP's imagery stops in Nov 2026, so
 *  VIIRS comes from NOAA-20 (from April 2018); earlier days use MODIS Terra. */
export function nasaDayLayer(date: string): string {
  return date >= "2018-04-01" ? "VIIRS_NOAA20_CorrectedReflectance_TrueColor" : "MODIS_Terra_CorrectedReflectance_TrueColor";
}

const gibsTiles = (date: string) => [
  `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${nasaDayLayer(date)}/default/${date}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`,
];

// under the borders and labels, over the plain land and water fills
const BEFORE = "roads";

/** Satellite imagery under the map's borders and labels: the cloud-free mosaic,
 *  and optionally NASA's picture of one day on top (smoke and burn scars show). */
const dayId = (day: string) => `sat-day-${day}`;
// a 375 m picture: fade it out as the zoom passes its sharpness, the mosaic shows through
const DAY_OPACITY: ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], 8, 0.92, 11, 0.3];

/** Whether NASA's picture of ``day`` is loaded for the current view (buffered mode). */
export function imageryLoaded(map: MaplibreMap | null, day: string | null): boolean {
  if (!map || !day) return true;
  const id = dayId(day);
  return !!map.getSource(id) && map.isSourceLoaded(id);
}

export function ImageryLayers({ day, buffered = false, upcoming = [] }: { day: string | null; buffered?: boolean; upcoming?: string[] }) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    const before = map.getLayer(BEFORE) ? BEFORE : undefined;
    map.addSource("sat-s2", { type: "raster", tiles: S2.tiles, tileSize: 256, maxzoom: S2.maxzoom, attribution: S2.attribution });
    map.addLayer({ id: "sat-s2", type: "raster", source: "sat-s2", paint: { "raster-fade-duration": 200 } }, before);
    return () => {
      try {
        if (map.getStyle() && map.getLayer("sat-s2")) map.removeLayer("sat-s2");
        if (map.getStyle() && map.getSource("sat-s2")) map.removeSource("sat-s2");
      } catch {}
    };
  }, [map]);
  useEffect(() => {
    if (!map || !day || buffered) return;
    const before = map.getLayer(BEFORE) ? BEFORE : undefined;
    map.addSource("sat-day", {
      type: "raster",
      tiles: gibsTiles(day),
      tileSize: 256,
      maxzoom: 9,
      attribution: `NASA EOSDIS GIBS (${nasaDayLayer(day).startsWith("VIIRS") ? "VIIRS NOAA-20" : "MODIS Terra"}, ${day})`,
    });
    map.addLayer({ id: "sat-day", type: "raster", source: "sat-day", paint: { "raster-opacity": DAY_OPACITY, "raster-fade-duration": 200 } }, before);
    return () => {
      try {
        if (map.getStyle() && map.getLayer("sat-day")) map.removeLayer("sat-day");
        if (map.getStyle() && map.getSource("sat-day")) map.removeSource("sat-day");
      } catch {}
    };
  }, [map, day, buffered]);

  // Buffered (partner maps): one layer per day, the coming days loading unseen; the
  // picture on screen stays until the new day's tiles are all in, then they swap, so
  // playing the timeline never shows the bare mosaic or a picture arriving late.
  const shown = useRef<string | null>(null);
  const wanted = useRef<string[]>([]);
  const upcomingKey = upcoming.join();
  useEffect(() => {
    if (!map || !buffered) return;
    wanted.current = day ? [day, ...upcoming.filter((d) => d !== day)] : [];
    const update = () => {
      if (!map.getStyle()) return;
      const before = map.getLayer(BEFORE) ? BEFORE : undefined;
      for (const d of wanted.current) {
        const id = dayId(d);
        if (map.getSource(id)) continue;
        map.addSource(id, {
          type: "raster", tiles: gibsTiles(d), tileSize: 256, maxzoom: 9,
          attribution: `NASA EOSDIS GIBS (${nasaDayLayer(d).startsWith("VIIRS") ? "VIIRS NOAA-20" : "MODIS Terra"}, ${d})`,
        });
        map.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": 0, "raster-fade-duration": 0 } }, before);
      }
      const current = wanted.current[0] ?? null;
      if (!current) shown.current = null;
      else if (imageryLoaded(map, current)) shown.current = current;
      // the shown day keeps its layer; any other day not wanted goes
      for (const l of map.getStyle().layers) {
        if (!l.id.startsWith("sat-day-")) continue;
        const d = l.id.slice("sat-day-".length);
        if (d !== shown.current && !wanted.current.includes(d)) {
          map.removeLayer(l.id);
          if (map.getSource(l.id)) map.removeSource(l.id);
        } else map.setPaintProperty(l.id, "raster-opacity", d === shown.current ? DAY_OPACITY : 0);
      }
    };
    update();
    const onData = (e: { sourceId?: string }) => {
      if (e.sourceId?.startsWith("sat-day-")) update();
    };
    map.on("sourcedata", onData);
    map.on("idle", update);
    return () => {
      map.off("sourcedata", onData);
      map.off("idle", update);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, buffered, day, upcomingKey]);
  // all day layers go when the satellite view or the NASA picture is switched off
  useEffect(() => {
    if (!map || !buffered) return;
    return () => {
      try {
        if (!map.getStyle()) return;
        for (const l of map.getStyle().layers) if (l.id.startsWith("sat-day-")) map.removeLayer(l.id);
        for (const id of Object.keys(map.getStyle().sources)) if (id.startsWith("sat-day-")) map.removeSource(id);
      } catch {}
      shown.current = null;
    };
  }, [map, buffered]);
  return null;
}
