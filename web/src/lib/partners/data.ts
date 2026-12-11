import "server-only";
import { api } from "@/lib/upstream";
import type { RiskLevel } from "@/lib/types";
import { partnerRisk, partnerUnitWeekly, type PartnerRisk } from "./model";
import { seasonOf, seasonWeek, SEASON_WEEKS, type Week } from "./season";
import type { Group, PartnerConfig } from "./types";

export type { Week } from "./season";

// Unit series change once a day (the 06:30 UTC refresh). Parsed copies are kept in
// memory and refreshed in the background after 10 minutes (stale-while-revalidate):
// a visitor never waits for a refetch once a value exists, only on the very first
// load after a restart, which warmPartner() starts as early as possible.
const FRESH = 10 * 60_000;
type Entry = { t: number; v: Promise<unknown>; ok: boolean; refreshing: boolean };
const memo = new Map<string, Entry>();
function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = memo.get(key);
  if (hit && (Date.now() - hit.t < FRESH || !hit.ok)) return hit.v as Promise<T>;
  if (hit) {
    // stale: answer with what we have, refresh once in the background
    if (!hit.refreshing) {
      hit.refreshing = true;
      load().then(
        (fresh) => memo.set(key, { t: Date.now(), v: Promise.resolve(fresh), ok: true, refreshing: false }),
        () => {
          hit.refreshing = false; // keep serving the old value; try again on a later request
        },
      );
    }
    return hit.v as Promise<T>;
  }
  const entry: Entry = { t: Date.now(), v: Promise.resolve(), ok: false, refreshing: false };
  entry.v = load().then(
    (v) => {
      entry.ok = true;
      return v;
    },
    (e) => {
      memo.delete(key);
      throw e;
    },
  );
  memo.set(key, entry);
  return entry.v as Promise<T>;
}

type ApiWeek = Week & { viirs_n: number; frp_modis: number; frp_viirs: number };

const weekOf = ({ week, modis, viirs, naive, harmonized, lo, hi, method }: ApiWeek): Week => ({ week, modis, viirs, naive, harmonized, lo, hi, method });

/** One ODLAR region's weekly series. With a partner: that partner's record, with the false
 *  positives it confirmed taken out (ml/odlar/partners); ODLAR's shared record if the
 *  partner's is not available (a unit outside its model, or the model service down). */
export function unitWeekly(slug: string, partner?: string): Promise<Week[]> {
  const shared = () => cached(`w:${slug}`, async () => (await api<ApiWeek[]>(`/regions/${slug}/series/weekly`)).map(weekOf));
  if (!partner) return shared();
  return cached(`pw:${partner}:${slug}`, async () => (await partnerUnitWeekly<ApiWeek>(partner, slug)).map(weekOf)).catch(shared);
}

/** The partner's own 7-day risk for every unit, or null when its model is not available. */
export function modelRisk(p: PartnerConfig): Promise<PartnerRisk | null> {
  return cached(`risk-model:${p.id}`, () => partnerRisk(p.id)).catch(() => null);
}

/** Sum of several units' weekly series, week by week. Ranges are added too:
 *  a conservative range for the total (the units' errors are not independent). */
export function sumWeeks(series: Week[][]): Week[] {
  const by = new Map<string, Week>();
  for (const rows of series) {
    for (const r of rows) {
      const a = by.get(r.week);
      if (!a) by.set(r.week, { ...r });
      else {
        a.modis += r.modis;
        a.viirs += r.viirs;
        a.naive += r.naive;
        a.harmonized += r.harmonized;
        a.lo += r.lo;
        a.hi += r.hi;
      }
    }
  }
  return [...by.values()].sort((a, b) => a.week.localeCompare(b.week));
}

export function groupWeekly(p: PartnerConfig, group: Group): Promise<Week[]> {
  return cached(`g:${p.id}:${group.id}`, async () => sumWeeks(await Promise.all(group.units.map((u) => unitWeekly(u.slug, p.id)))));
}

/** Start loading everything a partner's pages need, without waiting for it (first request after a restart). */
export function warmPartner(p: PartnerConfig): void {
  void Promise.all([allGroupsWeekly(p), unitsMeta(p), dataEnd(), allForecasts(p), modelRisk(p)]).catch(() => {});
}

export const allGroupsWeekly = (p: PartnerConfig) => Promise.all(p.groups.map(async (g) => ({ group: g, rows: await groupWeekly(p, g) })));

export type SeasonTotal = { season: number; harmonized: number; lo: number; hi: number; modis: number; viirs: number; naive: number; weeks: number };

export function seasonTotals(rows: Week[], start: number): SeasonTotal[] {
  const by = new Map<number, SeasonTotal>();
  for (const r of rows) {
    const s = seasonOf(r.week, start);
    const a = by.get(s) ?? { season: s, harmonized: 0, lo: 0, hi: 0, modis: 0, viirs: 0, naive: 0, weeks: 0 };
    a.harmonized += r.harmonized;
    a.lo += r.lo;
    a.hi += r.hi;
    a.modis += r.modis;
    a.viirs += r.viirs;
    a.naive += r.naive;
    a.weeks += 1;
    by.set(s, a);
  }
  return [...by.values()].sort((a, b) => a.season - b.season);
}

export type ToDate = { season: number; current: number; previous: number; average: number; lastWeek: number; lastWeekStart: string };

/** This season so far against the same weeks of earlier seasons (the layout of CONAF's daily report). */
export function seasonToDate(rows: Week[], start: number): ToDate | null {
  if (!rows.length) return null;
  const last = rows[rows.length - 1];
  const season = seasonOf(last.week, start);
  const cut = seasonWeek(last.week, start);
  const sums = new Map<number, number>();
  for (const r of rows) {
    if (seasonWeek(r.week, start) > cut) continue;
    const s = seasonOf(r.week, start);
    sums.set(s, (sums.get(s) ?? 0) + r.harmonized);
  }
  const prev5 = [1, 2, 3, 4, 5].map((k) => sums.get(season - k) ?? 0);
  return {
    season,
    current: sums.get(season) ?? 0,
    previous: sums.get(season - 1) ?? 0,
    average: prev5.reduce((a, b) => a + b, 0) / prev5.length,
    lastWeek: last.harmonized,
    lastWeekStart: last.week,
  };
}

/** Running total through a season, week by week (NaN past the last observed week). */
export function seasonCumulative(rows: Week[], season: number, start: number): number[] {
  const weekly = Array.from({ length: SEASON_WEEKS }, () => NaN);
  for (const r of rows) {
    if (seasonOf(r.week, start) !== season) continue;
    const w = seasonWeek(r.week, start);
    weekly[w] = (Number.isNaN(weekly[w]) ? 0 : weekly[w]) + r.harmonized;
  }
  let sum = 0;
  let seen = false;
  const last = weekly.reduce((acc, v, i) => (Number.isNaN(v) ? acc : i), -1);
  return weekly.map((v, i) => {
    if (i > last) return NaN;
    if (!Number.isNaN(v)) {
      sum += v;
      seen = true;
    }
    return seen ? sum : 0;
  });
}

export type Curves = { current: number[]; previous: number[]; average: number[]; season: number };

export function seasonCurves(rows: Week[], start: number): Curves | null {
  if (!rows.length) return null;
  const season = seasonOf(rows[rows.length - 1].week, start);
  // finished seasons end on week 51 or 52 depending on the calendar: hold the total to the end
  const filled = (c: number[]) => c.map((v, i) => (Number.isFinite(v) ? v : c.slice(0, i).reverse().find(Number.isFinite) ?? 0));
  const prev = [1, 2, 3, 4, 5].map((k) => filled(seasonCumulative(rows, season - k, start)));
  const average = Array.from({ length: SEASON_WEEKS }, (_, i) => prev.reduce((a, c) => a + c[i], 0) / prev.length);
  return { season, current: seasonCumulative(rows, season, start), previous: prev[0], average };
}

export type SeasonCalendar = {
  seasons: number[];
  matrix: number[][];
  raw: number[][];
  spread: number[][];
  /** 0 observed, -1 before the satellite record, -2 not yet (the weeks ahead) */
  state: number[][];
  lastWeek: string;
};

export function seasonCalendar(rows: Week[], start: number): SeasonCalendar {
  const first = seasonOf(rows[0]?.week ?? "2000-11-06", start);
  const lastWeek = rows[rows.length - 1]?.week ?? "2000-11-06";
  const lastSeason = seasonOf(lastWeek, start);
  const seasons = Array.from({ length: lastSeason - first + 1 }, (_, i) => first + i);
  const blank = (v: number) => seasons.map(() => Array.from({ length: SEASON_WEEKS }, () => v));
  const matrix = blank(0);
  const raw = blank(0);
  const spread = blank(0);
  const state = blank(-1);
  for (const r of rows) {
    const si = seasonOf(r.week, start) - first;
    const w = seasonWeek(r.week, start);
    matrix[si][w] += r.harmonized;
    raw[si][w] += r.naive;
    spread[si][w] = r.harmonized > 0 ? (r.hi - r.lo) / 2 / r.harmonized : 0;
    state[si][w] = 0;
  }
  // the rest of the current season has not happened: blank, not "no observation"
  const cur = seasons.length - 1;
  for (let w = seasonWeek(lastWeek, start) + 1; w < SEASON_WEEKS; w++) state[cur][w] = -2;
  return { seasons, matrix, raw, spread, state, lastWeek };
}

export type UnitMeta = {
  slug: string;
  area: number;
  probability: number | null;
  level: RiskLevel | null;
  expected7: number | null;
  /** the partner model's chance of an extreme week (over 3× the busy-week line), and whether it is high enough to flag */
  extreme?: number | null;
  extremeAlarm?: boolean;
};

/** Area and current 7-day risk of every ODLAR region in the partner's country, in one call. */
export function unitsMeta(p: PartnerConfig): Promise<Map<string, UnitMeta>> {
  return cached(`meta:${p.id}`, async () => {
    type Row = { slug: string; level: string; area_km2: number; risk?: { probability: number; level: RiskLevel; expected7: number } | null };
    const [rows, model] = await Promise.all([api<Row[]>("/regions", { search: `?country=${p.country}&lite=1` }), modelRisk(p)]);
    const own = new Map((model?.units ?? []).map((u) => [u.slug, u]));
    const out = new Map<string, UnitMeta>();
    for (const r of rows) {
      if (r.level === "country") continue;
      const m = own.get(r.slug);
      out.set(r.slug, m
        ? { slug: r.slug, area: r.area_km2, probability: m.probability, level: m.level, expected7: m.expected7, extreme: m.extreme, extremeAlarm: m.extreme_alarm }
        : { slug: r.slug, area: r.area_km2, probability: r.risk?.probability ?? null, level: r.risk?.level ?? null, expected7: r.risk?.expected7 ?? null });
    }
    return out;
  });
}

// same cut-offs as ml/odlar/config.py RISK_CUTOFFS
const LEVELS: [number, RiskLevel][] = [[0.2, "low"], [0.4, "moderate"], [0.6, "high"], [0.8, "very_high"], [1.01, "extreme"]];
export const levelOf = (p: number): RiskLevel => LEVELS.find(([t]) => p < t)![1];

/** Group risk as ODLAR does for parents: area-weighted mean of its units. */
export function groupRisk(group: Group, meta: Map<string, UnitMeta>): { probability: number; level: RiskLevel; expected7: number; extremeAlarm: boolean } | null {
  const us = group.units.map((u) => meta.get(u.slug)).filter((m): m is UnitMeta => !!m && m.probability != null);
  if (!us.length) return null;
  const area = us.reduce((a, m) => a + m.area, 0);
  const probability = us.reduce((a, m) => a + (m.probability ?? 0) * m.area, 0) / area;
  return { probability, level: levelOf(probability), expected7: us.reduce((a, m) => a + (m.expected7 ?? 0), 0), extremeAlarm: us.some((m) => m.extremeAlarm) };
}

export async function dataEnd(): Promise<string | null> {
  return cached("status", async () => {
    const s = await api<{ ml?: { data_end?: string } }>("/status");
    return s.ml?.data_end ?? null;
  });
}

export type RiskDetail = {
  as_of: string;
  short: { probability: number; level: RiskLevel; expected7: number; normal7: number | null; recent7: number | null; extreme?: number; extremeAlarm?: boolean };
  outlook: { q10: number; q50: number; q90: number; normal: number; signal: "above" | "below" | "normal" };
};

export async function unitRisk(slug: string, p?: PartnerConfig): Promise<RiskDetail | null> {
  const [d, model] = await Promise.all([cached(`risk:${slug}`, () => api<RiskDetail>(`/regions/${slug}/risk`).catch(() => null)), p ? modelRisk(p) : null]);
  const m = model?.units.find((u) => u.slug === slug);
  if (!d || !m) return d;
  return { ...d, as_of: model!.as_of, short: { ...d.short, probability: m.probability, level: m.level, expected7: m.expected7, extreme: m.extreme, extremeAlarm: m.extreme_alarm } };
}

/** One province's forecast: the next 7 days (daily fire danger, risk), the 13-week
 *  outlook against the usual range, and how the model scored on past years. */
export type UnitForecast = {
  as_of: string;
  days: { date: string; danger: number; tmax: number; rh: number; wind: number; precip: number }[];
  week: { probability: number; level: RiskLevel; expected7: number; normal7: number | null; extreme?: number; extremeAlarm?: boolean };
  outlook: { weeks: number; q10: number; q50: number; q90: number; normal: number; signal: "above" | "below" | "normal" };
  season: { start: string | null; peak: string | null; end: string | null };
  reliability: { week_auc: number | null; week_auc_season: number | null; outlook_coverage80: number | null; outlook_coverage80_season: number | null; test_years: number };
};

export function unitForecast(slug: string): Promise<UnitForecast | null> {
  return cached(`forecast:${slug}`, () => api<UnitForecast>(`/regions/${slug}/forecast`).catch(() => null));
}

/** Every unit's forecast (one request each, cached like the rest). */
/** Every unit's forecast (one request each, cached like the rest); the 7-day risk from the
 *  partner's own model where it has one. */
export async function allForecasts(p: PartnerConfig): Promise<{ slug: string; f: UnitForecast | null }[]> {
  const model = await modelRisk(p);
  const own = new Map((model?.units ?? []).map((u) => [u.slug, u]));
  return Promise.all(
    p.groups.flatMap((g) => g.units).map(async (u) => {
      const f = await unitForecast(u.slug);
      const m = own.get(u.slug);
      if (!f || !m) return { slug: u.slug, f };
      return { slug: u.slug, f: { ...f, week: { ...f.week, probability: m.probability, level: m.level, expected7: m.expected7, extreme: m.extreme, extremeAlarm: m.extreme_alarm } } };
    }),
  );
}
