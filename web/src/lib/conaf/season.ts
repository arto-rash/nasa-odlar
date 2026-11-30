// CONAF's fire season runs 1 July to 30 June. Weeks are ODLAR's (Monday start);
// a week belongs to the season its Monday falls in.

export type Week = { week: string; modis: number; viirs: number; naive: number; harmonized: number; lo: number; hi: number; method: string };

/** Columns of the season calendar: week 0 starts on 1 July, week 52 holds the last days of June. */
export const SEASON_WEEKS = 53;

export function seasonOf(iso: string): number {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  return m >= 7 ? y : y - 1;
}

export function seasonWeek(iso: string): number {
  const s = seasonOf(iso);
  const t = Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
  return Math.min(SEASON_WEEKS - 1, Math.max(0, Math.floor((t - Date.UTC(s, 6, 1)) / (7 * 86400_000))));
}

/** First week column of each month (Jul … Jun) in the season calendar. */
export const MONTH_STARTS = [0, 31, 62, 92, 123, 153, 184, 215, 243, 274, 304, 335].map((d) => Math.floor(d / 7));

/** Rank correlation (Spearman, average ranks for ties). */
export function spearman(a: number[], b: number[]): number | null {
  if (a.length !== b.length || a.length < 4) return null;
  const rank = (v: number[]) => {
    const idx = v.map((x, i) => [x, i] as const).sort((p, q) => p[0] - q[0]);
    const r = new Array<number>(v.length);
    for (let i = 0; i < idx.length; ) {
      let j = i;
      while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
      for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
      i = j + 1;
    }
    return r;
  };
  const ra = rank(a);
  const rb = rank(b);
  const n = a.length;
  const ma = ra.reduce((x, y) => x + y, 0) / n;
  const mb = rb.reduce((x, y) => x + y, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (ra[i] - ma) * (rb[i] - mb);
    da += (ra[i] - ma) ** 2;
    db += (rb[i] - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : null;
}
