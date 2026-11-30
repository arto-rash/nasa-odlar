// Fire seasons start on the 1st of the partner's start month (7 = July–June, the
// southern-hemisphere convention; 1 = the calendar year). Weeks are ODLAR's (Monday
// start); a week belongs to the season its Monday falls in. A season is named by the
// year it starts in.

export type Week = { week: string; modis: number; viirs: number; naive: number; harmonized: number; lo: number; hi: number; method: string };

/** Columns of the season calendar: week 0 starts on the 1st of the start month. A season has a
 *  53rd Monday only about one year in seven; that week joins the last column (as on odlar.app),
 *  so no column is empty in most seasons. */
export const SEASON_WEEKS = 52;

export function seasonOf(iso: string, start: number): number {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  return m >= start ? y : y - 1;
}

export function seasonWeek(iso: string, start: number): number {
  const s = seasonOf(iso, start);
  const t = Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
  return Math.min(SEASON_WEEKS - 1, Math.max(0, Math.floor((t - Date.UTC(s, start - 1, 1)) / (7 * 86400_000))));
}

/** First week column of each month of the season, and that month's index (0 = January), in season order. */
export function monthStarts(start: number): { week: number; month: number }[] {
  return Array.from({ length: 12 }, (_, i) => {
    const month = (start - 1 + i) % 12;
    const y = month < start - 1 ? 2001 : 2000; // any non-leap pair works for week columns
    const days = (Date.UTC(y, month, 1) - Date.UTC(2000, start - 1, 1)) / 86400_000;
    return { week: Math.floor(days / 7), month };
  });
}

/** "2026-2027" for a season across two years (as CONAF writes it), "2026" for a calendar year. */
export const seasonLabel = (y: number, start: number) => (start === 1 ? String(y) : `${y}-${y + 1}`);
export const seasonShort = (y: number, start: number) => (start === 1 ? String(y) : `${String(y).slice(2)}/${String(y + 1).slice(2)}`);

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
