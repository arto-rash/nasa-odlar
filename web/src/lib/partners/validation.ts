/** ODLAR's record checked against the partner's own fire records: the share of their
 *  fires that ODLAR detected, by size, period and region (see ml/odlar/validation/). */
export type Rate = { fires: number; detected: number; rate: number; area_ha: number; area_weighted_rate: number; false_match_baseline: number };
export type SizeRate = Rate & { size: string };

export type Validation = {
  source: { name: string; doi: string; license: string };
  method: { radius_km: number; window_days: number[]; min_ha: number; baseline: string };
  fires: number;
  all: Rate;
  /** with VIIRS (2012 on) and MODIS only (before) */
  viirs: Rate;
  modis: Rate;
  viirs_by_size: SizeRate[];
  all_by_size: SizeRate[];
  /** a looser test (near the ignition point or inside the burn scar's box): the upper bound */
  upper: { all: Rate; viirs: Rate; viirs_by_size: SizeRate[] };
  by_region: (Rate & { group: string; name: string })[];
  focus: Record<string, { viirs: Rate; modis: Rate; note?: string }>;
  by_season: (Rate & { season: number })[];
};
