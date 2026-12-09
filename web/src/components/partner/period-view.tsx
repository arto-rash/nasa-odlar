"use client";

import type { FeatureCollection, Geometry, Position } from "geojson";
import { useEffect, useRef, useState } from "react";
import { useTheme } from "@/components/layout/theme-toggle";
import { SENSOR_HEX } from "@/lib/colors";
import { fmt, fmtDate } from "@/lib/partners/i18n";
import { useSize } from "@/lib/use-size";
import { usePartner } from "./context";

/** One area's detections on exactly the chosen days (see the /period route). */
export type Period = { days: (readonly [string, number, number])[]; points: [number, number, 0 | 1][]; sampled: boolean; truncated: boolean };

/** Loads /period for ≤ 92 days; null while loading, "error" if it failed. */
export function usePeriod(area: string, from: string, to: string, enabled: boolean): Period | null | "error" {
  const key = `${area}|${from}|${to}`;
  const [got, setGot] = useState<{ key: string; v: Period | "error" } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const ac = new AbortController();
    fetch(`/period?area=${encodeURIComponent(area)}&from=${from}&to=${to}`, { signal: ac.signal })
      .then((r) => (r.ok ? (r.json() as Promise<Period>) : Promise.reject(new Error(String(r.status)))))
      .then((v) => setGot({ key, v }))
      .catch((e: unknown) => {
        if ((e as Error).name !== "AbortError") setGot({ key, v: "error" });
      });
    return () => ac.abort();
  }, [area, from, to, enabled, key]);
  return enabled && got?.key === key ? got.v : null;
}

const PAPER = { modis: "#c0261c", viirs: "#5b3e8f" };
const sensorColors = (theme: "dark" | "light") => (theme === "light" ? PAPER : { modis: SENSOR_HEX.modis, viirs: SENSOR_HEX.viirs });

/** Detections per day, stacked MODIS (below) and VIIRS. */
export function DayBars({ period, from, to }: { period: Period; from: string; to: string }) {
  const { lang, t } = usePartner();
  const [theme] = useTheme();
  const c = sensorColors(theme);
  const [ref, { width }] = useSize<HTMLDivElement>();
  // every day of the period, including the ones with none
  const all: string[] = [];
  for (let d = Date.parse(`${from}T00:00:00Z`); d <= Date.parse(`${to}T00:00:00Z`); d += 86400_000) all.push(new Date(d).toISOString().slice(0, 10));
  const by = new Map(period.days.map(([d, m, v]) => [d, [m, v] as const]));
  const top = Math.max(1, ...period.days.map(([, m, v]) => m + v));
  const h = 64;
  const bw = width / Math.max(1, all.length);
  return (
    <div>
      <p className="mb-1.5 text-[12px] text-faint">{t.search.perDay}</p>
      <div ref={ref}>
        {width > 0 && (
          <svg width={width} height={h + 16} className="block">
            {all.map((d, i) => {
              const [m, v] = by.get(d) ?? [0, 0];
              const hm = (m / top) * h;
              const hv = (v / top) * h;
              const x = i * bw + (bw > 4 ? 1 : 0);
              const w = Math.max(1, bw - (bw > 4 ? 2 : 0));
              return (
                <g key={d}>
                  <title>{`${fmtDate(d, lang)} · ${t.search.sensors.replace("{m}", fmt(m, lang)).replace("{v}", fmt(v, lang))}`}</title>
                  <rect x={i * bw} y={0} width={bw} height={h} fill="transparent" />
                  <rect x={x} y={h - hm} width={w} height={hm} fill={c.modis} rx={1} />
                  <rect x={x} y={h - hm - hv} width={w} height={hv} fill={c.viirs} rx={1} />
                </g>
              );
            })}
            <line x1={0} x2={width} y1={h + 0.5} y2={h + 0.5} className="stroke-line" />
            <text x={0} y={h + 13} className="fill-faint text-[10.5px] tabular-nums">
              {fmtDate(from, lang)}
            </text>
            {all.length > 1 && (
              <text x={width} y={h + 13} textAnchor="end" className="fill-faint text-[10.5px] tabular-nums">
                {fmtDate(to, lang)}
              </text>
            )}
          </svg>
        )}
      </div>
    </div>
  );
}

// the light province shapes, fetched once per page
let unitsShapes: Promise<FeatureCollection> | null = null;

/** The area's provinces with the period's detections on top: where the fires were,
 *  without leaving the page. A plain canvas (no map engine), fitted to the area. */
export function PeriodMap({ period, slugs }: { period: Period; slugs: string[] }) {
  const { partner } = usePartner();
  const [theme] = useTheme();
  const [ref, { width }] = useSize<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [shapes, setShapes] = useState<FeatureCollection | null>(null);
  useEffect(() => {
    unitsShapes ??= fetch(partner.shapes.units).then((r) => r.json() as Promise<FeatureCollection>);
    let alive = true;
    unitsShapes.then((s) => alive && setShapes(s)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [partner.shapes.units]);

  const slugKey = slugs.join();
  const feats = shapes?.features.filter((f) => slugs.includes(String(f.properties?.id))) ?? [];
  // the area's extent, longitudes squeezed by cos(latitude) so shapes keep their proportions
  const rings = (g: Geometry): Position[][] => (g.type === "Polygon" ? g.coordinates : g.type === "MultiPolygon" ? g.coordinates.flat() : []);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const f of feats) for (const r of rings(f.geometry)) for (const [x, y] of r) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  const k = Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
  const aspect = feats.length ? ((x1 - x0) * k) / Math.max(1e-6, y1 - y0) : 1;
  const height = Math.round(Math.min(420, Math.max(220, width / Math.max(0.6, aspect))));

  useEffect(() => {
    const cv = canvas.current;
    if (!cv || !width || !feats.length) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = width * dpr;
    cv.height = height * dpr;
    const ctx = cv.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const pad = 12;
    const s = Math.min((width - 2 * pad) / ((x1 - x0) * k), (height - 2 * pad) / (y1 - y0));
    const ox = (width - (x1 - x0) * k * s) / 2;
    const oy = (height - (y1 - y0) * s) / 2;
    const px = (lon: number) => ox + (lon - x0) * k * s;
    const py = (lat: number) => oy + (y1 - lat) * s;
    const light = theme === "light";
    ctx.lineJoin = "round";
    for (const f of feats) {
      ctx.beginPath();
      for (const r of rings(f.geometry)) r.forEach(([x, y], i) => (i ? ctx.lineTo(px(x), py(y)) : ctx.moveTo(px(x), py(y))));
      ctx.fillStyle = light ? "#f1e9de" : "rgba(255,240,225,0.04)";
      ctx.fill("evenodd");
      ctx.strokeStyle = light ? "#b9a998" : "rgba(255,240,225,0.28)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    const c = sensorColors(theme);
    const r = period.points.length > 5000 ? 1.4 : period.points.length > 800 ? 1.9 : 2.6;
    ctx.globalAlpha = 0.8;
    // VIIRS on top: finer, and the newer sensor
    for (const sensor of [0, 1] as const) {
      ctx.fillStyle = sensor ? c.viirs : c.modis;
      for (const [lon, lat, sn] of period.points) {
        if (sn !== sensor) continue;
        ctx.beginPath();
        ctx.arc(px(lon), py(lat), r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, theme, period, shapes, slugKey]);

  return (
    <div ref={ref} className="overflow-hidden rounded-lg border border-line bg-bg-sunken/30">
      <canvas ref={canvas} style={{ width: "100%", height }} className="block" />
    </div>
  );
}
