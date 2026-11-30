import conaf from "./conaf/public-stats.json";
import { spearman } from "./season";

// A partner's own published statistics: per group and season, [number of fires,
// area burned in ha]. CONAF: Resumen de ocurrencia y daño por comuna, 1985–2024,
// summed by today's regions from the commune rows' provinces (Easter Island apart).
type Stats = { source: string; seasons: number[]; regions: Record<string, Record<string, [number, number]>> };

const STATS: Record<string, Stats> = {
  conaf: conaf as unknown as Stats,
};

export const hasStats = (partner: string) => partner in STATS;

/** Fires and area burned the partner published for a group and season, if any. */
export function partnerSeason(partner: string, group: string, season: number): { n: number; ha: number } | null {
  const v = STATS[partner]?.regions[group]?.[String(season)];
  return v ? { n: v[0], ha: v[1] } : null;
}

/** Rank agreement of a season series with the partner's area burned, over seasons both have. */
export function agreement(partner: string, group: string, totals: { season: number; harmonized: number; naive: number }[], from = 2001) {
  const pairs = totals.map((s) => ({ s, c: partnerSeason(partner, group, s.season) })).filter((p) => p.c && p.s.season >= from);
  return {
    n: pairs.length,
    odlar: spearman(pairs.map((p) => p.s.harmonized), pairs.map((p) => p.c!.ha)),
    raw: spearman(pairs.map((p) => p.s.naive), pairs.map((p) => p.c!.ha)),
    first: pairs[0]?.s.season ?? null,
    last: pairs[pairs.length - 1]?.s.season ?? null,
    topPartner: [...pairs].sort((a, b) => b.c!.ha - a.c!.ha).slice(0, 5).map((p) => p.s.season),
    topOdlar: [...pairs].sort((a, b) => b.s.harmonized - a.s.harmonized).slice(0, 5).map((p) => p.s.season),
  };
}
