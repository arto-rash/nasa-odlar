"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import dynamic from "next/dynamic";
import Link from "next/link";
import type { FeatureCollection } from "geojson";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ExploreScopeProvider, type ExcludedZone, type ExploreScope, type PickedHotspot } from "@/components/explore/scope";
import { groupName } from "@/lib/partners/registry";
import es from "@/lib/partners/explore-es.json";
import type { RiskLevel, TimelinePoint } from "@/lib/types";
import en from "../../../messages/en.json";
import { usePartner } from "./context";
import { ReportCard } from "./report-card";

// The map, its layers and MapLibre are only needed on this page and only in the
// browser: they load here, behind a placeholder, not with every dashboard page.
const ExploreClient = dynamic(() => import("@/components/explore/explore-client").then((m) => m.ExploreClient), {
  ssr: false,
  loading: () => <div className="skeleton absolute inset-3 rounded-xl" />,
});

// "Paper & Ember" on the light basemap: red MODIS and violet VIIRS (warm and cool, as amber
// and cyan in the dark theme, so a theme switch does not swap their meaning), a soft halo in
// each dot's own colour for recent weeks, older weeks fade, a thin paper outline, quiet borders.
const PAPER_MAP = { modis: "#c0261c", viirs: "#5b3e8f", outline: "#fffaf2", regionLine: "#9a8b7b" };

/** ODLAR's own Explore (timeline, play/pause, satellite view, fires, forecast
 *  weeks, area drawing) limited to the partner's country, in the partner's language. */
export function PartnerExplore({ timeline, initialWeek, risk, zones }: {
  timeline: TimelinePoint[];
  initialWeek: string;
  /** the partner model's 7-day risk per unit (colours the provinces instead of ODLAR's worldwide model) */
  risk?: Record<string, { probability: number; level: string }>;
  /** reviewed false positives taken out of the partner's record */
  zones?: ExcludedZone[];
}) {
  const { partner, lang, t } = usePartner();
  // towns for the search (~90 KB), fetched with the map
  type Place = { n: string; c: string; s: string; p: [number, number] };
  const [places, setPlaces] = useState<Place[]>([]);
  useEffect(() => {
    if (!partner.shapes.places) return;
    let alive = true;
    fetch(partner.shapes.places)
      .then((r) => r.json() as Promise<Place[]>)
      .then((d) => alive && setPlaces(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [partner.shapes.places]);
  // the search box: every región (all its provincias), every provincia, then the towns
  // (cities first), each with its provincia
  const search = useMemo(() => {
    const unitName = new Map(partner.groups.flatMap((g) => g.units.map((u) => [u.slug, u.name] as const)));
    return {
      placeholder: t.regions.mapSearch,
      none: t.regions.none,
      items: [
        ...partner.groups.map((g) => ({ name: groupName(g), sub: g.code ? `${t.overview.region} ${g.code}` : undefined, slugs: g.units.map((u) => u.slug), group: g.id })),
        ...partner.groups.flatMap((g) => g.units.map((u) => ({ name: u.name, sub: groupName(g, true), slugs: [u.slug] }))),
        ...places.filter((pl) => unitName.has(pl.s)).map((pl) => ({ name: pl.n, sub: unitName.get(pl.s), slugs: [pl.s], point: pl.p })),
      ],
    };
  }, [partner.groups, t, places]);
  // a región's panel: its provincias (each opens its own panel) and a link to its page
  const groupPanel = useCallback((id: string, onUnit: (slug: string) => void) => <GroupPanel id={id} onUnit={onUnit} />, []);
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 5 * 60_000, refetchOnWindowFocus: false, retry: 1 } } }));
  // Explore's text in Spanish where the dashboard is in Spanish; English otherwise.
  // The locale stays "en" so its links ("/region/…") match the dashboard's own paths.
  const messages = lang === "es" ? { ...en, ...es } : en;
  // the country's provinces, once: each province's live properties (~25 KB) on the light
  // shapes (~190 KB) so borders show at once, then on the detailed ones (~500 KB gzipped)
  const [regions, setRegions] = useState<FeatureCollection | null>(null);
  // tile URLs must be absolute for the map; this component only renders in the browser's map page
  const b = partner.shapes.borders;
  const borders = b && typeof window !== "undefined" ? { tiles: `${window.location.origin}${b.path}/{z}/{x}/{y}.pbf`, maxzoom: b.maxzoom } : undefined;
  useEffect(() => {
    let alive = true;
    type Row = { id: number; slug: string; name_en: string; name_az: string; country: string; country_name_en: string; country_name_az: string; level: string; risk?: { probability: number; level: string } | null };
    const shapesOf = (url: string) => fetch(url).then((r) => r.json() as Promise<FeatureCollection>);
    const rowsP = fetch(`/api/v1/regions?country=${partner.country}&lite=1`).then((r) => r.json() as Promise<Row[]>);
    const merge = (shapes: FeatureCollection, rows: Row[]): FeatureCollection => {
        const bySlug = new Map(rows.map((r) => [r.slug, r]));
        const names = new Map(partner.groups.flatMap((g) => g.units.map((u) => [u.slug, u.name] as const)));
        const features = shapes.features.flatMap((f) => {
          const r = bySlug.get(String(f.properties?.id));
          if (!r) return [];
          const name = names.get(r.slug) ?? r.name_en;
          return [{
            ...f,
            properties: {
              id: r.id, slug: r.slug, name_en: name, name_az: name, country: r.country,
              country_name_en: r.country_name_en, country_name_az: r.country_name_az, level: r.level,
              probability: risk?.[r.slug]?.probability ?? r.risk?.probability ?? null,
              risk_level: risk?.[r.slug]?.level ?? r.risk?.level ?? null,
            },
          }];
        });
        return { type: "FeatureCollection", features };
    };
    let detailed = false;
    Promise.all([shapesOf(partner.shapes.units), rowsP])
      .then(([s, rows]) => alive && !detailed && setRegions(merge(s, rows)))
      .catch(() => {});
    if (partner.shapes.map)
      Promise.all([shapesOf(partner.shapes.map), rowsP])
        .then(([s, rows]) => {
          detailed = true;
          if (alive) setRegions(merge(s, rows));
        })
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [partner.shapes.units, partner.shapes.map, partner.country, partner.groups, risk]);
  // a clicked detection: its province (from the shapes) and the report form
  const hotspotPanel = useCallback(
    (h: PickedHotspot, close: () => void) => {
      const slug = regions ? unitAt(regions, h.lon, h.lat) : null;
      const name = slug ? (partner.groups.flatMap((g) => g.units).find((u) => u.slug === slug)?.name ?? null) : null;
      const zone = (zones ?? []).find((z) => (z.scope === "all" || z.date === h.date) && km(z.lat, z.lon, h.lat, h.lon) < z.radius_km);
      return <ReportCard key={`${h.lon},${h.lat},${h.date}`} h={h} unit={slug} unitName={name} zone={zone} close={close} />;
    },
    [regions, partner.groups, zones],
  );
  const riskOf = useCallback((slug: string) => risk?.[slug]?.level as RiskLevel | undefined, [risk]);
  const scope = useMemo<ExploreScope>(
    () => ({ country: partner.country, bounds: partner.bounds, light: PAPER_MAP, regions, borders, search, groupPanel, zones, hotspotPanel, riskOf }),
    // borders is rebuilt each render from stable values
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [partner.country, partner.bounds, regions, b?.path, b?.maxzoom, search, groupPanel, zones, hotspotPanel, riskOf],
  );
  // below the top bar (phones)
  return (
    <div className="fixed inset-x-0 bottom-0 top-[61px] z-0 lg:left-[264px] lg:top-0">
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <QueryClientProvider client={client}>
          <Tooltip.Provider delayDuration={120} skipDelayDuration={300}>
            <ExploreScopeProvider value={scope}>
              <ExploreClient timeline={timeline} initialWeek={initialWeek} />
            </ExploreScopeProvider>
          </Tooltip.Provider>
        </QueryClientProvider>
      </NextIntlClientProvider>
    </div>
  );
}

function GroupPanel({ id, onUnit }: { id: string; onUnit: (slug: string) => void }) {
  const { partner, t } = usePartner();
  const g = partner.groups.find((x) => x.id === id);
  if (!g) return null;
  return (
    <div className="pr-8">
      {g.code && <p className="text-[12px] text-faint">{t.overview.region} {g.code}</p>}
      <h2 className="font-display text-[24px] leading-tight">{groupName(g)}</h2>
      <Link href={`/region/${g.id}`} className="mt-2 inline-block text-[13.5px] font-medium text-[var(--accent-text)] hover:underline">
        {t.regions.mapOpen} →
      </Link>
      <p className="mt-5 text-[12px] uppercase tracking-wide text-faint">{t.regions.mapUnits}</p>
      <ul className="mt-1.5 divide-y divide-line/60">
        {g.units.map((u) => (
          <li key={u.slug}>
            <button type="button" onClick={() => onUnit(u.slug)} className="flex w-full items-center justify-between py-2 text-left text-[14px] hover:text-[var(--accent-text)]">
              {u.name} <span className="text-faint">›</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The unit whose shape holds a point (ray casting over its polygons). */
function unitAt(fc: FeatureCollection, lon: number, lat: number): string | null {
  const inRing = (ring: number[][]) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const inPoly = (rings: number[][][]) => inRing(rings[0]) && !rings.slice(1).some(inRing);
  for (const f of fc.features) {
    const g = f.geometry;
    const hit = g.type === "Polygon" ? inPoly(g.coordinates) : g.type === "MultiPolygon" ? g.coordinates.some(inPoly) : false;
    if (hit) return String(f.properties?.slug ?? "") || null;
  }
  return null;
}

const km = (la1: number, lo1: number, la2: number, lo2: number) => Math.hypot((la1 - la2) * 111, (lo1 - lo2) * 111 * Math.cos((la1 * Math.PI) / 180));
