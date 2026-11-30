"use client";

import type { ExpressionSpecification, GeoJSONSource, MapLayerMouseEvent } from "maplibre-gl";
import { NextIntlClientProvider } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { BaseMap, useMap, useMapTheme } from "@/components/map/base-map";
import { cn } from "@/lib/cn";
import { RISK_HEX } from "@/lib/colors";
import { fmt, fmtPct } from "@/lib/partners/i18n";
import { groupName } from "@/lib/partners/registry";
import { usePartner } from "./context";
import type { RiskLevel } from "@/lib/types";

export type RegionValue = { level: RiskLevel | null; current: number; average: number };
type Period = 1 | 7 | 30;
type ColorMode = "none" | "season" | "risk";


// below the 5-season average: blue; above: ember. Neutral within ±15%.
const RATIO_STEPS: [number, string, string][] = [
  [0.5, "#4f7fb8", "< −50%"],
  [0.85, "#87a9cf", "−50 … −15%"],
  [1.15, "#9a968e", "±15%"],
  [2, "#f39a45", "+15 … +100%"],
  [Infinity, "#e0213f", "> +100%"],
];
function ratioColor(current: number, average: number): string {
  const r = (current + 1) / (average + 1);
  return RATIO_STEPS.find(([t]) => r < t)![1];
}

const shapes = new Map<string, Promise<{ provinces: GeoJSON.FeatureCollection; regions: GeoJSON.FeatureCollection }>>();
const loadShapes = (urls: { units: string; groups: string }) => {
  const key = urls.units;
  if (!shapes.has(key)) {
    shapes.set(key, Promise.all([fetch(urls.units).then((r) => r.json()), fetch(urls.groups).then((r) => r.json())]).then(([provinces, regions]) => ({ provinces, regions })));
  }
  return shapes.get(key)!;
};

type Pts = { columns: string[]; points: (string | number)[][]; truncated: boolean };

function toGeo(d: Pts, end: string): GeoJSON.FeatureCollection {
  const ix = (c: string) => d.columns.indexOf(c);
  const t0 = Date.parse(`${end}T00:00:00Z`);
  return {
    type: "FeatureCollection",
    features: d.points.map((p) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [Number(p[ix("lon")]), Number(p[ix("lat")])] },
      properties: { a: Math.max(0, (t0 - Date.parse(`${p[ix("date")]}T00:00:00Z`)) / 86400_000), frp: Number(p[ix("frp")]) },
    })),
  };
}

const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

function Layers({ values, mode, fires, onHover }: { values: Record<string, RegionValue>; mode: ColorMode; fires: GeoJSON.FeatureCollection | null; onHover: (h: { id: string; region: string; x: number; y: number } | null) => void }) {
  const map = useMap()!;
  const theme = useMapTheme();
  const router = useRouter();
  const { partner } = usePartner();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    void loadShapes(partner.shapes).then(({ provinces, regions }) => {
      if (!alive || map.getSource("cl-prov")) return;
      map.addSource("cl-prov", { type: "geojson", data: provinces, promoteId: "id" });
      map.addSource("cl-reg", { type: "geojson", data: regions });
      map.addSource("cl-fires", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "cl-prov-fill", type: "fill", source: "cl-prov", paint: { "fill-color": "#000", "fill-opacity": 0 } });
      map.addLayer({
        id: "cl-prov-line", type: "line", source: "cl-prov",
        paint: { "line-color": theme === "dark" ? "#ffb37a" : "#8a4a2a", "line-opacity": ["interpolate", ["linear"], ["zoom"], 4, 0.12, 7, 0.4], "line-width": 0.6 },
      });
      map.addLayer({ id: "cl-reg-line", type: "line", source: "cl-reg", paint: { "line-color": theme === "dark" ? "#ffb37a" : "#8a4a2a", "line-opacity": 0.55, "line-width": 1.2 } });
      map.addLayer({
        id: "cl-fires-glow", type: "circle", source: "cl-fires",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3, 8, 7, 12, 14],
          "circle-color": theme === "dark" ? "#ff5a1f" : "#d2452a",
          "circle-opacity": theme === "dark" ? 0.22 : 0.12,
          "circle-blur": 0.8,
        },
      });
      map.addLayer({
        id: "cl-fires", type: "circle", source: "cl-fires",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 1.4, 8, 3, 12, 5.5],
          "circle-color": (theme === "dark"
            ? ["interpolate", ["linear"], ["get", "a"], 0, "#fff0c2", 1, "#ffb347", 4, "#ff6a2a", 14, "#c22b2a"]
            : ["interpolate", ["linear"], ["get", "a"], 0, "#6e1420", 1, "#a8262a", 4, "#d2452a", 14, "#f08a4a"]) as ExpressionSpecification,
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 6, 0, 9, 0.6],
          "circle-stroke-color": theme === "dark" ? "#2a0d06" : "#fffaf2",
        },
      });
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [map, theme, partner.shapes]);

  // region colours (by each province's region)
  useEffect(() => {
    if (!ready) return;
    const pairs: string[] = [];
    for (const [id, v] of Object.entries(values)) {
      pairs.push(id, mode === "risk" ? (v.level ? RISK_HEX[v.level] : "#777") : ratioColor(v.current, v.average));
    }
    map.setPaintProperty("cl-prov-fill", "fill-color", ["match", ["get", "group"], ...pairs, "#777"] as unknown as ExpressionSpecification);
    map.setPaintProperty("cl-prov-fill", "fill-opacity", [
      "case", ["boolean", ["feature-state", "hover"], false], mode === "none" ? 0.14 : 0.62, mode === "none" ? 0 : 0.42,
    ] as ExpressionSpecification);
  }, [ready, values, mode, map]);

  useEffect(() => {
    if (!ready) return;
    (map.getSource("cl-fires") as GeoJSONSource).setData(fires ?? { type: "FeatureCollection", features: [] });
  }, [ready, fires, map]);

  useEffect(() => {
    if (!ready) return;
    let hovered: string | null = null;
    const move = (e: MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f) return;
      const id = String(f.properties?.id);
      if (hovered && hovered !== id) map.setFeatureState({ source: "cl-prov", id: hovered }, { hover: false });
      hovered = id;
      map.setFeatureState({ source: "cl-prov", id }, { hover: true });
      map.getCanvas().style.cursor = "pointer";
      onHover({ id, region: String(f.properties?.group), x: e.point.x, y: e.point.y });
    };
    const leave = () => {
      if (hovered) map.setFeatureState({ source: "cl-prov", id: hovered }, { hover: false });
      hovered = null;
      map.getCanvas().style.cursor = "";
      onHover(null);
    };
    const click = (e: MapLayerMouseEvent) => {
      const r = e.features?.[0]?.properties?.group;
      if (r) router.push(`/region/${r}`);
    };
    map.on("mousemove", "cl-prov-fill", move);
    map.on("mouseleave", "cl-prov-fill", leave);
    map.on("click", "cl-prov-fill", click);
    return () => {
      map.off("mousemove", "cl-prov-fill", move);
      map.off("mouseleave", "cl-prov-fill", leave);
      map.off("click", "cl-prov-fill", click);
    };
  }, [ready, map, router, onHover]);

  return null;
}

function Segmented<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-lg border border-line bg-bg-elev/80 p-0.5">
      {options.map(([v, label]) => (
        <button
          key={String(v)}
          type="button"
          onClick={() => onChange(v)}
          className={cn("flex-1 whitespace-nowrap rounded-md px-2.5 py-1 text-[12.5px] transition", value === v ? "bg-panel-hover text-text shadow-sm" : "text-faint hover:text-text")}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Chile on ODLAR's own basemap: live detections, province and region borders, regions coloured on request. */
export function FireMap({ dataEnd, values, height = 640, className }: { dataEnd: string; values: Record<string, RegionValue>; height?: number; className?: string }) {
  const { partner, lang, t } = usePartner();
  // only the partner's own country: neighbours' fires are not theirs to watch
  const area = partner.country;
  const [period, setPeriod] = useState<Period>(7);
  const [mode, setMode] = useState<ColorMode>("none");
  const [data, setData] = useState<{ key: string; fires: GeoJSON.FeatureCollection; n: number; truncated: boolean } | null>(null);
  const [hover, setHover] = useState<{ id: string; region: string; x: number; y: number } | null>(null);
  const key = `${dataEnd}:${period}`;

  useEffect(() => {
    let alive = true;
    const end = Date.parse(`${dataEnd}T00:00:00Z`);
    const start = iso(end - (period - 1) * 86400_000);
    fetch(`/api/v1/hotspots?start=${start}&end=${dataEnd}&region=${area}&limit=50000`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: Pts) => alive && setData({ key, fires: toGeo(d, dataEnd), n: d.points.length, truncated: d.truncated }))
      .catch(() => alive && setData({ key, fires: { type: "FeatureCollection", features: [] }, n: 0, truncated: false }));
    return () => {
      alive = false;
    };
  }, [dataEnd, period, key, area]);

  const loading = data?.key !== key;
  const hv = hover ? values[hover.region] : null;
  const hr = hover ? partner.groups.find((g) => g.id === hover.region) : null;
  const hp = hr?.units.find((u) => u.slug === hover?.id);
  const legend = useMemo(
    () =>
      mode === "season"
        ? RATIO_STEPS.map(([, c, l]) => [c, l] as const)
        : mode === "risk"
          ? (["low", "moderate", "high", "very_high", "extreme"] as const).map((l) => [RISK_HEX[l], t.level[l]] as const)
          : null,
    [mode, t],
  );

  return (
    <div className={cn("overflow-hidden rounded-xl border border-line bg-panel", className)}>
      <div className="space-y-2.5 border-b border-line p-3">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[14px] font-medium">{t.map.title}</p>
          <p className="text-[12px] tabular text-faint">{loading ? t.map.loading : `${fmt(data?.n ?? 0, lang)} ${t.map.detections}`}</p>
        </div>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
          <div className="min-w-[200px] flex-1">
            <p className="mb-1 text-[11.5px] text-faint">{t.map.period}</p>
            <Segmented<Period> value={period} onChange={setPeriod} options={[[1, t.map.day], [7, t.map.week], [30, t.map.month]]} />
          </div>
          <div className="min-w-[260px] flex-[1.4]">
            <p className="mb-1 text-[11.5px] text-faint">{t.map.color}</p>
            <Segmented<ColorMode> value={mode} onChange={setMode} options={[["none", t.map.none], ["season", t.map.vsAverage], ["risk", t.map.risk]]} />
          </div>
        </div>
        {legend && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-faint">
            {legend.map(([c, l]) => (
              <span key={l} className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm" style={{ background: c }} />
                {l}
              </span>
            ))}
          </div>
        )}
        {data?.truncated && !loading && <p className="text-[11.5px] text-faint">{t.map.truncated}</p>}
      </div>
      <div className="relative" style={{ height }}>
      <NextIntlClientProvider locale="en" messages={{}}>
        <BaseMap className="absolute inset-0" terrain={false} controlsPosition="bottom-right" options={{ bounds: partner.bounds, fitBoundsOptions: { padding: { top: 24, bottom: 24, left: 24, right: 24 } }, maxPitch: 0, dragRotate: false }}>
          <Layers values={values} mode={mode} fires={loading ? null : (data?.fires ?? null)} onHover={setHover} />
        </BaseMap>
      </NextIntlClientProvider>

      <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg border border-line bg-panel/90 px-3 py-2 text-[11.5px] text-faint backdrop-blur">
        <span className="mr-2">{t.map.age}</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-16 rounded-sm" style={{ background: "linear-gradient(90deg,#fff0c2,#ffb347,#ff6a2a,#c22b2a)" }} />
          {t.map.today} → {t.map.older}
        </span>
      </div>

      {hover && hr && (
        <div
          className="pointer-events-none absolute z-10 min-w-[200px] rounded-lg border border-line-strong bg-panel-solid/95 px-3 py-2 text-[12.5px] shadow-2xl"
          style={{ left: Math.min(hover.x + 16, 9999), top: hover.y + 16 }}
        >
          <p className="font-medium text-text">
            {hp?.name} <span className="font-normal text-faint">· {hr.code ? `${hr.code} ` : ""}{groupName(hr, true)}</span>
          </p>
          {hv && (
            <>
              <p className="mt-1 text-dim">
                {t.overview.current}: <span className="tabular text-text">{fmt(hv.current, lang)}</span>{" "}
                <span className="text-faint">({fmtPct(hv.average > 0 ? (hv.current / hv.average - 1) * 100 : null, lang)} {t.map.vsAverage})</span>
              </p>
              {hv.level && (
                <p className="text-dim">
                  {t.overview.risk}: <span style={{ color: RISK_HEX[hv.level] }}>{t.level[hv.level]}</span>
                </p>
              )}
            </>
          )}
          <p className="mt-1 text-[11.5px] text-faint">{t.map.click}</p>
        </div>
      )}
      </div>
    </div>
  );
}
