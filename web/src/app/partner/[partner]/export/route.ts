import { type NextRequest } from "next/server";
import { dataEnd, groupWeekly, seasonTotals, unitWeekly, type Week } from "@/lib/partners/data";
import { seasonSpan } from "@/lib/partners/i18n";
import { partnerSeason } from "@/lib/partners/public-stats";
import { allUnits, getPartner, groupById, groupName, unitBySlug } from "@/lib/partners/registry";
import { seasonLabel, seasonOf } from "@/lib/partners/season";
import { currentUser, getLang } from "@/lib/partners/server";
import { pick, type PartnerConfig } from "@/lib/partners/types";
import { api } from "@/lib/upstream";
import { kml, shapefileZip, type Field } from "@/lib/partners/geo-files";

export const dynamic = "force-dynamic";

type Cell = string | number | null;
/** What a download covers: one or more rows of output, each a group or a single unit. */
type Area = { id: string; rows: { id: string; name: string; code: string; group: boolean; slugs: string[] }[] };

function resolveArea(p: PartnerConfig, area: string): Area | null {
  const row = (g: NonNullable<ReturnType<typeof groupById>>) => ({ id: g.id, name: groupName(g), code: g.code ?? "", group: true, slugs: g.units.map((u) => u.slug) });
  if (area === "all") return { id: "all", rows: p.groups.map(row) };
  const g = groupById(p, area);
  if (g) return { id: g.id, rows: [row(g)] };
  const u = unitBySlug(p, area);
  if (u) return { id: u.unit.slug, rows: [{ id: u.unit.slug, name: u.unit.name, code: u.group.code ?? "", group: false, slugs: [u.unit.slug] }] };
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

export async function GET(req: NextRequest, { params }: { params: Promise<{ partner: string }> }) {
  const p = getPartner((await params).partner);
  if (!p) return new Response("Not found", { status: 404 });
  if (!(await currentUser(p))) return new Response("Unauthorized", { status: 401 });
  const lang = await getLang(p);
  const es = lang === "es"; // column names follow the language: Spanish or English
  const q = req.nextUrl.searchParams;
  const area = resolveArea(p, q.get("area") ?? "");
  const kind = q.get("kind") ?? "weekly";
  const format = q.get("format") ?? "csv-es";
  if (!area || !["weekly", "season", "hotspots"].includes(kind) || !["csv-es", "csv", "geojson", "kml", "shp"].includes(format)) {
    return Response.json({ message: "area, kind (weekly|season|hotspots) and format (csv-es|csv|geojson|kml|shp)" }, { status: 422 });
  }
  const gis = format === "geojson" || format === "kml" || format === "shp";
  if (gis && kind !== "hotspots") return Response.json({ message: "geojson, kml and shp are only for hotspots" }, { status: 422 });
  const excel = format === "csv-es";
  const start = p.seasonStart;
  const end = (await dataEnd().catch(() => null)) ?? new Date().toISOString().slice(0, 10);
  const stats = kind === "season" && p.publicStats ? ` ${es ? "Columnas" : "Columns"} ${p.id}_*: ${pick(p.publicStats.source, lang)}.` : "";
  const note = es
    ? `ODLAR para ${p.org} (piloto). Fuente: NASA FIRMS (MODIS, VIIRS), datos hasta ${end}. focos_corregidos y su rango están en la escala VIIRS S-NPP (continuada desde NOAA-20 tras el 2-11-2026); antes de 2012 se calibran desde MODIS. Son focos de calor satelitales, no número de incendios ni superficie afectada. Temporada: ${seasonSpan(lang, start)}.${stats}`
    : `ODLAR for ${p.org} (pilot). Source: NASA FIRMS (MODIS, VIIRS), data through ${end}. corrected and its range are on the VIIRS S-NPP scale (continued from NOAA-20 after 2 Nov 2026); before 2012 they are calibrated from MODIS. These are satellite fire detections, not number of fires or area burned. Season: ${seasonSpan(lang, start)}.${stats}`;
  const fname = `odlar_${p.id}_${area.id}_${kind}`;

  if (kind === "weekly" || kind === "season") {
    const series = await Promise.all(
      area.rows.map(async (r) => ({ r, rows: r.group ? await groupWeekly(p, groupById(p, r.id)!) : await unitWeekly(r.slugs[0], p.id) })),
    );
    let header: string[];
    let rows: Cell[][];
    if (kind === "weekly") {
      header = es
        ? ["semana", "temporada", "region", "area", "focos_corregidos", "rango_min", "rango_max", "focos_modis", "focos_viirs", "focos_brutos", "metodo"]
        : ["week", "season", "region", "area", "corrected", "range_min", "range_max", "modis", "viirs", "raw", "method"];
      rows = series.flatMap(({ r, rows }) =>
        rows.map((w: Week) => [w.week, seasonLabel(seasonOf(w.week, start), start), r.code, r.name, r2(w.harmonized), r2(w.lo), r2(w.hi), w.modis, w.viirs, w.naive, w.method]),
      );
    } else {
      header = es
        ? ["temporada", "region", "area", "focos_corregidos", "rango_min", "rango_max", "focos_modis", "focos_viirs", "focos_brutos", "semanas"]
        : ["season", "region", "area", "corrected", "range_min", "range_max", "modis", "viirs", "raw", "weeks"];
      if (p.publicStats) header.push(...(es ? [`${p.id}_incendios`, `${p.id}_superficie_ha`] : [`${p.id}_fires`, `${p.id}_area_ha`]));
      rows = series.flatMap(({ r, rows }) =>
        seasonTotals(rows, start).map((s) => {
          const out: Cell[] = [seasonLabel(s.season, start), r.code, r.name, r2(s.harmonized), r2(s.lo), r2(s.hi), s.modis, s.viirs, s.naive, s.weeks];
          if (p.publicStats) {
            const c = r.group ? partnerSeason(p.id, r.id, s.season) : null;
            out.push(c?.n ?? null, c?.ha ?? null);
          }
          return out;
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
  const units = allUnits(p);
  const slugs = area.rows.flatMap((r) => r.slugs);
  const parts = await Promise.all(
    slugs.map(async (slug) => ({ slug, d: await api<Pts>("/hotspots", { search: `?start=${from}&end=${to}&region=${slug}&limit=50000&detail=1` }) })),
  );
  const pts = parts
    .flatMap(({ slug, d }) => {
      const ix = (c: string) => d.columns.indexOf(c);
      const u = units.find((x) => x.slug === slug)!;
      const g = groupById(p, u.group)!;
      const it = ix("time");
      const ic = ix("confidence");
      return d.points.map((x) => ({
        date: String(x[ix("date")]), lat: Number(x[ix("lat")]), lon: Number(x[ix("lon")]),
        // overpass time in UTC as HH:MM, and FIRMS confidence 0-100 (VIIRS low/nominal/high mapped to 30/60/90)
        time: it >= 0 ? `${String(x[it]).slice(0, 2)}:${String(x[it]).slice(2, 4)}` : null,
        conf: ic >= 0 ? Number(x[ic]) : null,
        sensor: x[ix("sensor")] === "V" ? "VIIRS" : "MODIS", sat: String(x[ix("satellite")]), frp: Number(x[ix("frp")]),
        unit: u.name, group: g.code ?? groupName(g, true),
      }));
    })
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""));
  const truncated = parts.some((x) => x.d.truncated);

  if (format === "geojson") {
    const fc = {
      type: "FeatureCollection",
      properties: { note, truncated },
      features: pts.map((x) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [x.lon, x.lat] },
        properties: es
          ? { fecha: x.date, hora_utc: x.time, sensor: x.sensor, satelite: x.sat, frp_mw: x.frp, confianza: x.conf, unidad: x.unit, region: x.group }
          : { date: x.date, time_utc: x.time, sensor: x.sensor, satellite: x.sat, frp_mw: x.frp, confidence: x.conf, unit: x.unit, region: x.group },
      })),
    };
    return new Response(JSON.stringify(fc), {
      headers: { "Content-Type": "application/geo+json", "Content-Disposition": `attachment; filename="${fname}_${from}_${to}.geojson"`, "Cache-Control": "private, no-store" },
    });
  }
  const hnote =
    (es
      ? "Focos de calor individuales, sin corregir, de NASA FIRMS. Hora del paso del satélite en UTC (Chile continental: UTC-3 en verano, UTC-4 en invierno). frp_mw = potencia radiativa del fuego (intensidad). confianza 0-100 según FIRMS (VIIRS bajo/nominal/alto = 30/60/90). "
      : "Individual raw fire detections from NASA FIRMS. Satellite overpass time in UTC (mainland Chile: UTC-3 in summer, UTC-4 in winter). frp_mw = fire radiative power (intensity). confidence 0-100 from FIRMS (VIIRS low/nominal/high = 30/60/90). ") +
    (truncated ? (es ? "AVISO: recortado a 50.000 por unidad. " : "WARNING: cut at 50,000 per unit. ") : "") +
    "https://odlar.app";
  const cells = (x: (typeof pts)[number]): Cell[] => [x.date, x.time, x.lat, x.lon, x.sensor, x.sat, x.frp, x.conf, x.unit, x.group];
  const names = es
    ? ["fecha", "hora_utc", "lat", "lon", "sensor", "satelite", "frp_mw", "confianza", "unidad", "region"]
    : ["date", "time_utc", "lat", "lon", "sensor", "satellite", "frp_mw", "confidence", "unit", "region"];
  const file = `${fname}_${from}_${to}`;
  if (format === "shp") {
    const sizes: Omit<Field, "name">[] = [
      { type: "C", size: 10 }, { type: "C", size: 5 }, { type: "N", size: 10, decimals: 5 }, { type: "N", size: 11, decimals: 5 },
      { type: "C", size: 5 }, { type: "C", size: 10 }, { type: "N", size: 9, decimals: 1 }, { type: "N", size: 3 },
      { type: "C", size: 60 }, { type: "C", size: 40 },
    ];
    const fields = names.map((name, i) => ({ name, ...sizes[i] }));
    const body = shapefileZip(file, fields, pts.map((x) => ({ lon: x.lon, lat: x.lat, values: cells(x) })));
    return new Response(new Uint8Array(body), {
      headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${file}_shp.zip"`, "Cache-Control": "private, no-store" },
    });
  }
  if (format === "kml") {
    const body = kml(
      `ODLAR · ${area.rows.map((r) => r.name).join(", ")} · ${from} – ${to}`,
      hnote,
      names,
      pts.map((x) => ({ lon: x.lon, lat: x.lat, values: cells(x), title: `${x.date} ${x.time ?? ""} UTC · ${x.frp} MW`, when: x.time ? `${x.date}T${x.time}:00Z` : x.date })),
    );
    return new Response(body, {
      headers: { "Content-Type": "application/vnd.google-earth.kml+xml; charset=utf-8", "Content-Disposition": `attachment; filename="${file}.kml"`, "Cache-Control": "private, no-store" },
    });
  }
  return new Response(csv(names, pts.map(cells), hnote, excel), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${fname}_${from}_${to}.csv"`, "Cache-Control": "private, no-store" },
  });
}
