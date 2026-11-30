import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { FeatureCollection } from "geojson";
import { useEffect, useState } from "react";
import { useMap } from "@/components/map/base-map";
import { http } from "@/lib/client";
import { regionsViewQuery } from "@/lib/map-data";
import { useExploreScope } from "@/components/explore/scope";

/*
 * Region polygons are loaded by the browser, never during server rendering, and
 * only for what is on screen: with the whole world they add up to tens of MB.
 * The API answers by zoom level, like map tiles:
 *   zoom < 4  country outlines (the whole world, one small request)
 *   zoom < 5  provinces simplified to ~3 km in the visible area
 *   zoom < 7  provinces simplified to ~1 km in the visible area
 *   zoom ≥ 7  provinces at full map detail in the visible area
 * The visible area is snapped to a grid (10° / 5° / 1°) so panning reuses cached answers.
 */

type View = { zoom: number; bbox: string | null };
type Map = NonNullable<ReturnType<typeof useMap>>;

/** The visible area widened to a grid of ``step`` degrees (plus one cell), as "w,s,e,n". */
function snappedBounds(map: Map, step: number): string {
  const b = map.getBounds();
  const snap = (v: number, up: boolean) => (up ? Math.ceil(v / step) : Math.floor(v / step)) * step;
  const w = Math.max(-180, snap(b.getWest(), false) - step);
  const s = Math.max(-85, snap(b.getSouth(), false) - step);
  const e = Math.min(180, snap(b.getEast(), true) + step);
  const n = Math.min(85, snap(b.getNorth(), true) + step);
  return `${w},${s},${e},${n}`;
}

function viewOf(map: Map): View {
  const z = map.getZoom();
  if (z < 4) return { zoom: 2, bbox: null };
  if (z < 5) return { zoom: 4, bbox: snappedBounds(map, 10) };
  if (z < 7) return { zoom: 6, bbox: snappedBounds(map, 5) };
  return { zoom: 8, bbox: snappedBounds(map, 1) };
}

/**
 * What a fire map should ask for at the current view: detections in the visible
 * area (the whole world when zoomed far out; the API sends a random sample of
 * the real points when there are more than a map can draw), and the density
 * grid's cell size (``step``). ``cell`` (per-cell sums) is not used by the maps:
 * centred cell dots read as an artificial grid.
 */
export type PointView = { cell: number | null; bbox: string | null; step: number; limit: number };

function pointViewOf(map: Map): PointView {
  const z = map.getZoom();
  // fewer dots when zoomed far out: enough to read the pattern, quick to send
  if (z < 3) return { cell: null, bbox: null, step: 1, limit: 8000 };
  if (z < 5) return { cell: null, bbox: snappedBounds(map, 5), step: 0.25, limit: 15000 };
  return { cell: null, bbox: snappedBounds(map, 1), step: 0.1, limit: 30000 };
}

/** Reports the PointView whenever the map stops moving. Use inside <BaseMap>. */
export function MapViewWatcher({ onChange }: { onChange: (v: PointView) => void }) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    let last = "";
    const update = () => {
      const v = pointViewOf(map);
      const key = `${v.cell}|${v.bbox}|${v.step}|${v.limit}`;
      if (key !== last) {
        last = key;
        onChange(v);
      }
    };
    update();
    map.on("moveend", update);
    return () => {
      map.off("moveend", update);
    };
  }, [map, onChange]);
  return null;
}

/** Regions in view, and whether they are countries (zoomed out) or provinces. Use inside <BaseMap>. */
export function useViewportRegions(): { geojson: FeatureCollection | null; countries: boolean } {
  const map = useMap();
  const [view, setView] = useState<View | null>(null);
  useEffect(() => {
    if (!map) return;
    const update = () => {
      const next = viewOf(map);
      setView((prev) => (prev && prev.zoom === next.zoom && prev.bbox === next.bbox ? prev : next));
    };
    update();
    map.on("moveend", update);
    return () => {
      map.off("moveend", update);
    };
  }, [map]);
  // a partner's Explore shows only its country's regions (see explore/scope.tsx); when it
  // brings its own shapes (one small file for the whole country) they serve every zoom
  const scope = useExploreScope();
  const own = scope && scope.regions !== undefined;
  const { data: fetched } = useQuery({
    ...regionsViewQuery(view?.zoom, view?.bbox, scope?.country),
    enabled: view !== null && !own,
    placeholderData: keepPreviousData,
  });
  const data = own ? (scope.regions ?? undefined) : fetched;
  // decided by what is shown (the previous answer stays up while a new zoom loads)
  const countries = !!data && data.features.length > 0 && data.features.every((f) => f.properties?.level === "country");
  return { geojson: data ?? null, countries };
}

/** One country's outline and provinces (~500 m detail), e.g. Azerbaijan's signature glow. */
export function useCountryShape(country = "az", enabled = true): FeatureCollection | null {
  const { data } = useQuery({
    enabled,
    queryKey: ["regions-country", country],
    queryFn: () => http<FeatureCollection>(`/regions/geojson?country=${country}&zoom=5`),
    staleTime: 30 * 60_000,
  });
  return data ?? null;
}
