import conafPublic from "./conaf-public.json";
import { spearman } from "./season";

// CONAF's own published statistics (Resumen de ocurrencia y daño por comuna,
// 1985–2024, October 2024 edition, conaf.cl), summed by today's regions from the
// commune rows' provinces. Easter Island is kept apart from mainland Valparaíso.
type Pub = { source: string; seasons: number[]; regions: Record<string, Record<string, [number, number]>> };
const PUB = conafPublic as unknown as Pub;

export const CONAF_SOURCE = PUB.source;

/** [number of fires, area burned in ha] for a region and season, if published. */
export function conafSeason(region: string, season: number): { n: number; ha: number } | null {
  const v = PUB.regions[region]?.[String(season)];
  return v ? { n: v[0], ha: v[1] } : null;
}

export const conafSeasons = () => PUB.seasons;

/** Rank agreement of a season series with CONAF's area burned, over complete seasons both have. */
export function agreement(region: string, totals: { season: number; harmonized: number; naive: number }[], from = 2001) {
  const pairs = totals.map((s) => ({ s, c: conafSeason(region, s.season) })).filter((p) => p.c && p.s.season >= from);
  return {
    n: pairs.length,
    odlar: spearman(pairs.map((p) => p.s.harmonized), pairs.map((p) => p.c!.ha)),
    raw: spearman(pairs.map((p) => p.s.naive), pairs.map((p) => p.c!.ha)),
    first: pairs[0]?.s.season ?? null,
    last: pairs[pairs.length - 1]?.s.season ?? null,
    topConaf: [...pairs].sort((a, b) => b.c!.ha - a.c!.ha).slice(0, 5).map((p) => p.s.season),
    topOdlar: [...pairs].sort((a, b) => b.s.harmonized - a.s.harmonized).slice(0, 5).map((p) => p.s.season),
  };
}
