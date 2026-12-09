import type { PartnerConfig } from "./types";

/** The partner's own fire statistics by cause: per season (July–June, named by the
 *  year it ends), per cause code (1.1 … 4.1), per region code, fires and hectares. */
export type CausesData = {
  source: { name: string; url: string; edition: string };
  labels: Record<string, string>;
  seasons: { season: number; fires: Record<string, Record<string, number>>; ha: Record<string, Record<string, number>> }[];
};

/** One period's totals for a region: [cause, fires, ha], largest area first. */
export type CauseRow = [cause: string, fires: number, ha: number];
export type CausePeriod = { from: number; to: number; rows: CauseRow[]; fires: number; ha: number };

/** The latest season, the last ten and the whole record, for one region code. */
export function causesFor(p: PartnerConfig, code: string): CausePeriod[] | null {
  const c = p.causes;
  if (!c || !c.seasons.length) return null;
  const last = c.seasons.at(-1)!.season;
  const first = c.seasons[0].season;
  const periods: [number, number][] = [
    [last, last],
    [Math.max(first, last - 9), last],
    [first, last],
  ];
  const out = periods.map(([from, to]) => {
    const acc = new Map<string, [number, number]>();
    for (const s of c.seasons) {
      if (s.season < from || s.season > to) continue;
      for (const k of Object.keys(c.labels)) {
        const a = acc.get(k) ?? [0, 0];
        a[0] += s.fires[k]?.[code] ?? 0;
        a[1] += s.ha[k]?.[code] ?? 0;
        acc.set(k, a);
      }
    }
    const rows: CauseRow[] = [...acc].map(([k, [f, h]]) => [k, f, h] as CauseRow).filter((r) => r[1] > 0 || r[2] > 0);
    rows.sort((a, b) => b[2] - a[2] || b[1] - a[1]);
    return { from, to, rows, fires: rows.reduce((a, r) => a + r[1], 0), ha: rows.reduce((a, r) => a + r[2], 0) };
  });
  return out[2].fires > 0 ? out : null;
}
