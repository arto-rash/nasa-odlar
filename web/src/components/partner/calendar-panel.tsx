"use client";

import { Download, Map as MapIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { fmt, fmtDate } from "@/lib/partners/i18n";
import { seasonOf, seasonWeek } from "@/lib/partners/season";
import { usePartner } from "./context";
import { DateRangePicker } from "./date-range-picker";
import { DayBars, PeriodMap, usePeriod } from "./period-view";
import { SeasonCalendar } from "./season-calendar";

/** One week of the record: Monday, corrected value, its range, raw count. */
export type WeekRow = [week: string, value: number, lo: number, hi: number, raw: number];

type Cal = { seasons: number[]; matrix: number[][]; raw: number[][]; spread: number[][]; state: number[][] };

const DAY = 86400_000;
const t0 = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
/** The same calendar dates `years` earlier or later. */
const shiftYears = (s: string, years: number) => `${Number(s.slice(0, 4)) + years}${s.slice(4)}`;

/** Weeks that overlap [from, to] (a week counts if any of its 7 days is inside). */
function overlapping(weeks: WeekRow[], from: string, to: string): WeekRow[] {
  const a = t0(from);
  const b = t0(to);
  return weeks.filter(([w]) => t0(w) <= b && t0(w) + 6 * DAY >= a);
}

/** The season calendar with a date search above it: totals for any period, compared
 *  with the same dates in every other season, its weeks outlined on the calendar. */
export function CalendarPanel({ cal, weeks, area }: { cal: Cal; weeks: WeekRow[]; area: string }) {
  const { partner, lang, t } = usePartner();
  const s = t.search;
  const start = partner.seasonStart;
  const first = weeks[0]?.[0] ?? "2000-11-01";
  const lastDay = iso(t0(weeks[weeks.length - 1]?.[0] ?? first) + 6 * DAY);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  // cheap (a few thousand weeks at most): computed on each render
  const result = (() => {
    if (!from || !to) return null;
    if (from > to || from < first || to > lastDay) return { error: true as const };
    const inRange = overlapping(weeks, from, to);
    const sum = (rows: WeekRow[], k: 1 | 2 | 3 | 4) => rows.reduce((acc, r) => acc + r[k], 0);
    const value = sum(inRange, 1);
    // the same dates in every other season fully inside the record
    const others: number[] = [];
    for (let y = -30; y <= 30; y++) {
      if (y === 0) continue;
      const f = shiftYears(from, y);
      const e = shiftYears(to, y);
      if (f < first || e > lastDay) continue;
      others.push(sum(overlapping(weeks, f, e), 1));
    }
    const average = others.length ? others.reduce((a, b) => a + b, 0) / others.length : null;
    const rank = 1 + others.filter((v) => v > value).length;
    const highlight = new Set(inRange.map(([w]) => `${cal.seasons.indexOf(seasonOf(w, start))}:${seasonWeek(w, start)}`));
    const days = (t0(to) - t0(from)) / DAY + 1;
    return { error: false as const, value, lo: sum(inRange, 2), hi: sum(inRange, 3), raw: sum(inRange, 4), n: inRange.length, average, rank, of: others.length + 1, highlight, firstWeek: inRange[0]?.[0], days };
  })();

  // a click on the calendar searches that week
  const onCell = (si: number, w: number) => {
    const hit = weeks.filter(([wk]) => seasonOf(wk, start) === cal.seasons[si] && seasonWeek(wk, start) === w);
    if (!hit.length) return;
    setFrom(hit[0][0]);
    setTo(iso(t0(hit[hit.length - 1][0]) + 6 * DAY));
  };

  const ok = result && !result.error ? result : null;
  // up to 92 days: the detections on exactly those days (the calendar itself is weekly)
  const exact = !!ok && ok.days <= 92;
  const period = usePeriod(area, from, to, exact);
  const loaded = period && period !== "error" ? period : null;
  const count = loaded ? loaded.days.reduce((a, [, m, v]) => [a[0] + m, a[1] + v], [0, 0]) : null;
  const slugs = partner.groups.find((g) => g.id === area)?.units.map((u) => u.slug) ?? [area];
  const dayLabel = (n: number) => (n === 1 ? s.day1 : s.days.replace("{n}", String(n)));

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-line bg-bg-sunken/40 p-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-[13px] font-medium">{s.title}</p>
          <DateRangePicker
            from={from}
            to={to}
            min={first}
            max={lastDay}
            onChange={(a, b) => {
              setFrom(a);
              setTo(b);
            }}
          />
        </div>

        {!result && <p className="mt-2.5 text-[12.5px] text-faint">{s.hint}</p>}
        {result?.error && <p className="mt-2.5 text-[12.5px] text-risk-extreme">{s.invalid}</p>}
        {ok && (
          <div className="mt-3 grid gap-3 border-t border-line pt-3 md:grid-cols-[1fr_1fr_auto] md:items-center">
            {exact ? (
              <div>
                <p className="text-[12px] text-faint">
                  {from === to ? fmtDate(from, lang) : `${fmtDate(from, lang)} – ${fmtDate(to, lang)}`} · {dayLabel(ok.days)}
                </p>
                {count ? (
                  <>
                    <p className="mt-0.5">
                      <span className="font-display text-[24px] leading-none tabular">{fmt(count[0] + count[1], lang)}</span>{" "}
                      <span className="text-[13px] text-dim">{s.exact}</span>
                    </p>
                    <p className="mt-0.5 text-[12px] text-faint">{s.sensors.replace("{m}", fmt(count[0], lang)).replace("{v}", fmt(count[1], lang))}</p>
                  </>
                ) : (
                  <p className={cn("mt-1.5 text-[13px]", period === "error" ? "text-risk-extreme" : "text-faint")}>{period === "error" ? s.failed : s.loading}</p>
                )}
                <p className="mt-1 text-[12px] text-faint">
                  {s.weekly.replace("{value}", fmt(ok.value, lang))}
                  {ok.hi > ok.lo && <> ({s.range} {fmt(ok.lo, lang)}–{fmt(ok.hi, lang)})</>}
                </p>
              </div>
            ) : (
              <div>
                <p className="text-[12px] text-faint">
                  {fmtDate(from, lang)} – {fmtDate(to, lang)} · {s.weeks.replace("{n}", String(ok.n))}
                </p>
                <p className="mt-0.5">
                  <span className="font-display text-[24px] leading-none tabular">{fmt(ok.value, lang)}</span>{" "}
                  <span className="text-[13px] text-dim">{s.result}</span>
                </p>
                <p className="mt-0.5 text-[12px] text-faint">
                  {ok.hi > ok.lo && <>{s.range} {fmt(ok.lo, lang)}–{fmt(ok.hi, lang)} · </>}
                  {s.raw} {fmt(ok.raw, lang)}
                </p>
                <p className="mt-0.5 text-[12px] text-faint">{s.longPeriod}</p>
              </div>
            )}
            {ok.average != null && (
              <div>
                <p className="text-[12px] text-faint">
                  {s.others} <span className="text-faint/80">({s.othersWeekly})</span>
                </p>
                <p className="mt-0.5 text-[14px]">
                  {s.average} <b className="tabular">{fmt(ok.average, lang)}</b>
                  {ok.average > 0 && (
                    <span className={cn("ml-2 text-[13px]", ok.value > ok.average * 1.15 ? "text-[var(--accent-text)]" : ok.value < ok.average * 0.85 ? "text-[var(--risk-low)]" : "text-dim")}>
                      {s.ratio.replace("{x}", fmt(ok.value / ok.average, lang, 1))}
                    </span>
                  )}
                </p>
                <p className="mt-0.5 text-[12px] text-faint">{s.rank.replace("{rank}", String(ok.rank)).replace("{n}", String(ok.of))}</p>
              </div>
            )}
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]">
              {ok.firstWeek && (
                <Link href={`/map?w=${ok.firstWeek}`} className="inline-flex items-center gap-1.5 text-[var(--accent-text)] hover:underline">
                  <MapIcon className="size-4" /> {s.map}
                </Link>
              )}
              {ok.days <= 92 ? (
                <a href={`/export?area=${area}&kind=hotspots&format=csv-es&from=${from}&to=${to}`} className="inline-flex items-center gap-1.5 text-dim hover:text-text">
                  <Download className="size-4" /> {s.download}
                </a>
              ) : (
                <span className="text-[12px] text-faint">{s.tooLong}</span>
              )}
            </div>
          </div>
        )}
        {loaded && (
          <div className="mt-3 border-t border-line pt-3">
            {loaded.days.length === 0 ? (
              <p className="text-[12.5px] text-faint">{s.none}</p>
            ) : (
              <div className={cn("grid gap-4", ok && ok.days > 1 && "md:grid-cols-[1fr_1.1fr] md:items-start")}>
                {ok && ok.days > 1 && <DayBars period={loaded} from={from} to={to} />}
                <div>
                  <p className="mb-1.5 text-[12px] text-faint">{s.mapTitle}</p>
                  <PeriodMap period={loaded} slugs={slugs} />
                  {loaded.sampled && <p className="mt-1.5 text-[11.5px] text-faint">{s.sampled}</p>}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <SeasonCalendar {...cal} highlight={ok?.highlight} onCell={onCell} />
    </div>
  );
}
