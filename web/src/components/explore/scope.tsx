"use client";

import { createContext, useContext } from "react";

/**
 * Explore limited to one country, for partner dashboards (conaf.odlar.app):
 * detections, fires and region shapes of that country only, the map opening on
 * it, and the page embedded in the dashboard instead of filling the window.
 * odlar.app's own Explore never sets it, so nothing there changes.
 */
export type ExploreScope = {
  country: string;
  bounds: [[number, number], [number, number]];
  /** Light basemap only: a colour per sensor, age shown by fading (fresh solid, older
   *  translucent), no glow, a thin outline; plus a quieter colour for region borders. */
  light?: { modis: string; viirs: string; outline: string; regionLine: string };
  /** The country's province shapes with live properties (id, slug, names, risk_level),
   *  loaded once: used at every zoom instead of the per-view shape queries. null while loading. */
  regions?: import("geojson").FeatureCollection | null;
  /** Province borders at full resolution as vector tiles (absolute URL template ending in
   *  {z}/{x}/{y}.pbf, layer "borders", zooms 3 to `maxzoom`): drawn instead of the lines of
   *  `regions`, which are simplified. */
  borders?: { tiles: string; maxzoom: number };
  /** A search box over the map for the partner's regions and provinces. */
  search?: { items: import("@/components/map/region-search").SearchItem[]; placeholder: string; none: string };
  /** The panel of one of the partner's regions (opened from the search): its provinces,
   *  each opening its own panel through `onUnit`, and a link to the region's page. */
  groupPanel?: (id: string, onUnit: (slug: string) => void) => import("react").ReactNode;
  /** The partner model's 7-day risk level of a unit, where it has one (instead of ODLAR's worldwide model's). */
  riskOf?: (slug: string) => import("@/lib/types").RiskLevel | undefined;
  /** Places taken out of the partner's record (reviewed false positives), drawn as circles. */
  zones?: ExcludedZone[];
  /** What opens when a detection on the map is clicked (e.g. reporting it as a false positive). */
  hotspotPanel?: (h: PickedHotspot, close: () => void) => import("react").ReactNode;
};

export type ExcludedZone = { id: number; lat: number; lon: number; radius_km: number; scope: "all" | "day"; date: string | null; label: string };
export type PickedHotspot = { lon: number; lat: number; sensor: "M" | "V"; frp: number; date: string };

const ScopeCtx = createContext<ExploreScope | null>(null);

export const ExploreScopeProvider = ScopeCtx.Provider;
export const useExploreScope = () => useContext(ScopeCtx);
