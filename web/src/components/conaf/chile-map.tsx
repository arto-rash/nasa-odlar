"use client";

import maplibregl, { type GeoJSONSource, type Map as MLMap } from "maplibre-gl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { RISK_HEX } from "@/lib/colors";
import { DICT, fmt, fmtPct, type Lang } from "@/lib/conaf/i18n";
import type { RiskLevel } from "@/lib/types";

export type MapValue = { name: string; level: RiskLevel | null; probability: number | null; current: number; average: number };

// below the 5-season average: slate blue; above: ember. Neutral at ±15%.
function ratioColor(current: number, average: number): string {
  if (average < 1 && current < 1) return "#5b5e63";
  const r = (current + 1) / (average + 1);
  if (r < 0.5) return "#4f7fb8";
  if (r < 0.85) return "#87a9cf";
  if (r <= 1.15) return "#8d8a83";
  if (r <= 2) return "#f39a45";
  return "#e0213f";
}

export function ChileMap({ values, lang, height = 620 }: { values: Record<string, MapValue>; lang: Lang; height?: number }) {
  const t = DICT[lang];
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const shapes = useRef<GeoJSON.FeatureCollection | null>(null);
  const [mode, setMode] = useState<"risk" | "season">("season");
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({
      container: el.current,
      style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "rgba(0,0,0,0)" } }] },
      bounds: [[-76.5, -56], [-66, -17.4]],
      fitBoundsOptions: { padding: 12 },
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      renderWorldCopies: false,
    });
    m.touchZoomRotate.disableRotation();
    m.on("load", async () => {
      const gj = await fetch("/conaf/chile-regions.geojson").then((r) => r.json());
      shapes.current = gj;
      m.addSource("regions", { type: "geojson", data: gj, promoteId: "id" });
      m.addLayer({ id: "fill", type: "fill", source: "regions", paint: { "fill-color": ["coalesce", ["get", "color"], "#555"], "fill-opacity": ["case", ["boolean", ["feature-state", "hover"], false], 1, 0.82] } });
      m.addLayer({ id: "line", type: "line", source: "regions", paint: { "line-color": "#111213", "line-width": 1 } });
      map.current = m;
      paint();
    });
    let hovered: string | null = null;
    m.on("mousemove", "fill", (e) => {
      const f = e.features?.[0];
      if (!f) return;
      const id = String(f.properties?.id);
      if (hovered && hovered !== id) m.setFeatureState({ source: "regions", id: hovered }, { hover: false });
      hovered = id;
      m.setFeatureState({ source: "regions", id }, { hover: true });
      m.getCanvas().style.cursor = "pointer";
      setHover({ id, x: e.point.x, y: e.point.y });
    });
    m.on("mouseleave", "fill", () => {
      if (hovered) m.setFeatureState({ source: "regions", id: hovered }, { hover: false });
      hovered = null;
      m.getCanvas().style.cursor = "";
      setHover(null);
    });
    m.on("click", "fill", (e) => {
      const id = e.features?.[0]?.properties?.id;
      if (id) router.push(`/region/${id}`);
    });
    return () => {
      m.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function paint() {
    const m = map.current;
    const src = m?.getSource("regions") as GeoJSONSource | undefined;
    const fc = shapes.current;
    if (!m || !src || !fc) return;
    src.setData({
      ...fc,
      features: fc.features.map((f) => {
        const v = values[String(f.properties?.id)];
        const color = !v ? "#444" : mode === "risk" ? (v.level ? RISK_HEX[v.level] : "#555") : ratioColor(v.current, v.average);
        return { ...f, properties: { ...f.properties, color } };
      }),
    });
  }
  useEffect(paint, [mode, values]);

  const hv = hover ? values[hover.id] : null;
  return (
    <div className="relative">
      <div className="mb-3 flex rounded-full border border-line p-0.5 text-[12.5px]">
        {(["season", "risk"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setMode(k)}
            className={cn("flex-1 rounded-full px-3 py-1 transition", mode === k ? "bg-panel-hover text-text" : "text-faint hover:text-text")}
          >
            {k === "season" ? t.overview.average : t.overview.risk}
          </button>
        ))}
      </div>
      <div ref={el} style={{ height }} className="w-full" />
      {hv && hover && (
        <div
          className="pointer-events-none absolute z-10 min-w-[180px] rounded-md border border-line-strong bg-panel-solid/95 px-3 py-2 text-[12.5px] shadow-2xl"
          style={{ left: Math.min(hover.x + 14, 140), top: hover.y + 50 }}
        >
          <p className="mb-1 font-medium text-text">{hv.name}</p>
          <p className="text-dim">
            {t.overview.current}: <span className="tabular text-text">{fmt(hv.current, lang)}</span>
          </p>
          <p className="text-dim">
            {t.overview.average}: <span className="tabular text-text">{fmt(hv.average, lang)}</span>{" "}
            <span className="text-faint">({fmtPct(hv.average > 0 ? (hv.current / hv.average - 1) * 100 : null, lang)})</span>
          </p>
          {hv.level && (
            <p className="text-dim">
              {t.overview.risk}: <span style={{ color: RISK_HEX[hv.level] }}>{t.level[hv.level]}</span>
            </p>
          )}
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-faint">
        {(mode === "season"
          ? [["#4f7fb8", "< −50%"], ["#87a9cf", "−50 … −15%"], ["#8d8a83", "±15%"], ["#f39a45", "+15 … +100%"], ["#e0213f", "> +100%"]]
          : (["low", "moderate", "high", "very_high", "extreme"] as const).map((l) => [RISK_HEX[l], t.level[l]])
        ).map(([c, l]) => (
          <span key={l} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: c }} />
            {l}
          </span>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-faint">{t.overview.mapHint}</p>
    </div>
  );
}
