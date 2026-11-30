import { type NextRequest } from "next/server";
import { dataEnd, provinceWeekly, regionWeekly, seasonTotals, type Week } from "@/lib/conaf/data";
import { seasonLabel } from "@/lib/conaf/i18n";
import { conafSeason } from "@/lib/conaf/public-stats";
import { seasonOf } from "@/lib/conaf/season";
import { ALL_PROVINCES, provinceBySlug, REGIONS, regionById, regionName } from "@/lib/conaf/regions";
import { getLang, currentUser } from "@/lib/conaf/server";
import { api } from "@/lib/upstream";

export const dynamic = "force-dynamic";

type Cell = string | number | null;
type Area = { id: string; name: string; units: { id: string; name: string; region: string; regionName: string; slugs: string[] }[] };

function resolveArea(area: string): Area | null {
  if (area === "chile") {
    return { id: "chile", name: "Chile", units: REGIONS.map((r) => ({ id: r.id, name: regionName(r), region: r.code, regionName: regionName(r), slugs: r.provinces.map((p) => p.slug) })) };
  }
  const r = regionById(area);
  if (r) return { id: r.id, name: regionName(r), units: [{ id: r.id, name: regionName(r), region: r.code, regionName: regionName(r), slugs: r.provinces.map((p) => p.slug) }] };
  const p = provinceBySlug(area);
  if (p) return { id: p.province.slug, name: p.province.name, units: [{ id: p.province.slug, name: p.province.name, region: p.region.code, regionName: regionName(p.region), slugs: [p.province.slug] }] };
  return null;
}

function csv(header: string[], rows: Cell[][], note: string, es: boolean): string {
  const sep = es ? ";" : ",";
  const cell = (v: Cell) => {
    if (v == null) return "";
    if (typeof v === "number") {
      const s = String(v);
      return es ? s.replace(".", ",") : s;
    }
    return /[";,\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  const lines = [header.join(sep), ...rows.map((r) => r.map(cell).join(sep))];
  // the note goes last, so Excel reads the first line as the column names
  return `﻿${lines.join("\r\n")}\r\n\r\n${cell(note)}\r\n`;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

export async function GET(req: NextRequest) {
  if (!(await currentUser())) return new Response("Unauthorized", { status: 401 });
  const lang = await getLang();
  const es = lang === "es";
  const q = req.nextUrl.searchParams;
  const area = resolveArea(q.get("area") ?? "");
  const kind = q.get("kind") ?? "weekly";
  const format = q.get("format") ?? "csv-es";
  if (!area || !["weekly", "season", "hotspots"].includes(kind) || !["csv-es", "csv", "geojson"].includes(format)) {
    return Response.json({ message: "area, kind (weekly|season|hotspots) and format (csv-es|csv|geojson)" }, { status: 422 });
  }
  if (format === "geojson" && kind !== "hotspots") return Response.json({ message: "geojson is only for hotspots" }, { status: 422 });
  const excel = format === "csv-es";
  const end = (await dataEnd().catch(() => null)) ?? new Date().toISOString().slice(0, 10);
  const note = es
    ? `ODLAR para CONAF (piloto). Fuente: NASA FIRMS (MODIS, VIIRS), datos hasta ${end}. focos_corregidos y su rango están en la escala VIIRS S-NPP (continuada desde NOAA-20 tras el 2-11-2026); antes de 2012 se calibran desde MODIS. Son focos de calor satelitales, no número de incendios ni superficie afectada. Temporada = 1 de julio a 30 de junio.${kind === "season" ? " Columnas conaf_*: estadísticas públicas de CONAF (resumen por comuna 1985-2024), Valparaíso sin Isla de Pascua." : ""}`
    : `ODLAR for CONAF (pilot). Source: NASA FIRMS (MODIS, VIIRS), data through ${end}. corrected and its range are on the VIIRS S-NPP scale (continued from NOAA-20 after 2 Nov 2026); before 2012 they are calibrated from MODIS. These are satellite fire detections, not number of fires or area burned. Season = 1 July to 30 June.${kind === "season" ? " conaf_* columns: CONAF public statistics (per-commune summary 1985-2024), Valparaíso without Easter Island." : ""}`;
  const fname = `odlar_conaf_${area.id}_${kind}`;

  if (kind === "weekly" || kind === "season") {
    const series = await Promise.all(
      area.units.map(async (u) => ({ u, rows: regionById(u.id) ? await regionWeekly(regionById(u.id)!) : await provinceWeekly(u.slugs[0]) })),
    );
    let header: string[];
    let rows: Cell[][];
    if (kind === "weekly") {
      header = es
        ? ["semana", "temporada", "region", "area", "focos_corregidos", "rango_min", "rango_max", "focos_modis", "focos_viirs", "focos_brutos", "metodo"]
        : ["week", "season", "region", "area", "corrected", "range_min", "range_max", "modis", "viirs", "raw", "method"];
      rows = series.flatMap(({ u, rows }) =>
        rows.map((w: Week) => [w.week, seasonLabel(seasonOf(w.week)), u.region, u.name, r2(w.harmonized), r2(w.lo), r2(w.hi), w.modis, w.viirs, w.naive, w.method]),
      );
    } else {
      header = es
        ? ["temporada", "region", "area", "focos_corregidos", "rango_min", "rango_max", "focos_modis", "focos_viirs", "focos_brutos", "semanas", "conaf_incendios", "conaf_superficie_ha"]
        : ["season", "region", "area", "corrected", "range_min", "range_max", "modis", "viirs", "raw", "weeks", "conaf_fires", "conaf_area_ha"];
      rows = series.flatMap(({ u, rows }) =>
        seasonTotals(rows).map((s) => {
          const c = regionById(u.id) ? conafSeason(u.id, s.season) : null;
          return [seasonLabel(s.season), u.region, u.name, r2(s.harmonized), r2(s.lo), r2(s.hi), s.modis, s.viirs, s.naive, s.weeks, c?.n ?? null, c?.ha ?? null];
        }),
      );
    }
    return new Response(csv(header, rows, note, excel), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${fname}.csv"`, "Cache-Control": "private, no-store" },
    });
  }

  // individual detections: at most 92 days, like the public API
  const from = q.get("from") ?? "";
  const to = q.get("to") ?? "";
  const ok = /^\d{4}-\d{2}-\d{2}$/;
  if (!ok.test(from) || !ok.test(to) || to < from || (Date.parse(to) - Date.parse(from)) / 86400_000 > 92) {
    return Response.json({ message: es ? "Fechas desde/hasta válidas, máximo 92 días." : "Valid from/to dates, at most 92 days." }, { status: 422 });
  }
  type Pts = { columns: string[]; points: (string | number)[][]; truncated: boolean };
  const slugs = area.units.flatMap((u) => u.slugs);
  const parts = await Promise.all(
    slugs.map(async (slug) => ({ slug, d: await api<Pts>("/hotspots", { search: `?start=${from}&end=${to}&region=${slug}&limit=50000` }) })),
  );
  const pts = parts.flatMap(({ slug, d }) => {
    const ix = (c: string) => d.columns.indexOf(c);
    const meta = ALL_PROVINCES.find((p) => p.slug === slug)!;
    const reg = regionById(meta.region)!;
    return d.points.map((p) => ({
      date: String(p[ix("date")]), lat: Number(p[ix("lat")]), lon: Number(p[ix("lon")]),
      sensor: p[ix("sensor")] === "V" ? "VIIRS" : "MODIS", sat: String(p[ix("satellite")]), frp: Number(p[ix("frp")]),
      province: meta.name, region: reg.code,
    }));
  }).sort((a, b) => a.date.localeCompare(b.date));
  const truncated = parts.some((p) => p.d.truncated);

  if (format === "geojson") {
    const fc = {
      type: "FeatureCollection",
      properties: { note, truncated },
      features: pts.map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: { fecha: p.date, sensor: p.sensor, satelite: p.sat, frp_mw: p.frp, provincia: p.province, region: p.region } })),
    };
    return new Response(JSON.stringify(fc), {
      headers: { "Content-Type": "application/geo+json", "Content-Disposition": `attachment; filename="${fname}_${from}_${to}.geojson"`, "Cache-Control": "private, no-store" },
    });
  }
  const header = es ? ["fecha", "lat", "lon", "sensor", "satelite", "frp_mw", "provincia", "region"] : ["date", "lat", "lon", "sensor", "satellite", "frp_mw", "province", "region"];
  const hnote = (es ? "Focos de calor individuales, sin corregir, de NASA FIRMS. " : "Individual raw fire detections from NASA FIRMS. ") + (truncated ? (es ? "AVISO: recortado a 50.000 por provincia. " : "WARNING: cut at 50,000 per province. ") : "") + "https://odlar.app";
  return new Response(csv(header, pts.map((p) => [p.date, p.lat, p.lon, p.sensor, p.sat, p.frp, p.province, p.region]), hnote, excel), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${fname}_${from}_${to}.csv"`, "Cache-Control": "private, no-store" },
  });
}
