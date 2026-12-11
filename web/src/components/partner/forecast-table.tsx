"use client";

import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { fmt, fmtDate } from "@/lib/partners/i18n";
import type { RiskLevel } from "@/lib/types";
import { usePartner } from "./context";
import { Select } from "./select";
import { ExtremeBadge, RiskBadge } from "./ui";

export type ForecastRow = {
  slug: string;
  name: string;
  group: string;
  order: number;
  probability: number | null;
  level: RiskLevel | null;
  expected7: number | null;
  normal7: number | null;
  /** the partner model's extreme-week probability, and whether its alarm is on */
  extreme?: number | null;
  extremeAlarm?: boolean;
  /** the next 7 days: date and fire-weather danger 0–100 */
  days: [string, number][];
  outlook: { q10: number; q50: number; q90: number; normal: number; signal: "above" | "below" | "normal" } | null;
};

type Key = "risk" | "order" | "outlook";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** 13-week median against normal, for sorting (above normal first). */
const outlookRatio = (r: ForecastRow) => (r.outlook && r.outlook.normal > 0 ? r.outlook.q50 / r.outlook.normal : -1);

function dangerColor(d: number) {
  if (d >= 85) return "var(--risk-extreme)";
  if (d >= 70) return "var(--risk-very_high)";
  if (d >= 50) return "var(--risk-high)";
  if (d >= 30) return "var(--risk-moderate)";
  return "var(--risk-low)";
}

/** Seven small bars, one per day, height and colour by fire-weather danger. */
export function DangerDays({ days }: { days: [string, number][] }) {
  const { lang, t } = usePartner();
  if (!days.length) return <span className="text-faint">–</span>;
  return (
    <span className="inline-flex h-6 items-end gap-[3px]" aria-label={t.forecast.danger}>
      {days.map(([d, v]) => (
        <span
          key={d}
          title={`${fmtDate(d, lang)} · ${fmt(v, lang)}`}
          className="w-[7px] rounded-[2px]"
          style={{ height: `${Math.max(12, Math.min(100, v))}%`, background: dangerColor(v) }}
        />
      ))}
    </span>
  );
}

function Outlook({ o }: { o: ForecastRow["outlook"] }) {
  const { lang, t } = usePartner();
  if (!o) return <span className="text-faint">–</span>;
  const f = t.forecast;
  return (
    <span className="block">
      <span className={cn(o.signal === "above" ? "text-[var(--accent-text)]" : o.signal === "below" ? "text-[var(--risk-low)]" : "text-dim")}>{f.signal[o.signal]}</span>
      <span className="block text-[12px] text-faint tabular">
        {f.range.replace("{lo}", fmt(o.q10, lang)).replace("{hi}", fmt(o.q90, lang))} · {f.vsNormal.replace("{n}", fmt(o.normal, lang))}
      </span>
    </span>
  );
}

/** Every unit's forecast, searchable and sortable (highest risk first by default). */
export function ForecastTable({ rows, orderLabel, alarmAt }: { rows: ForecastRow[]; orderLabel: string | null; alarmAt?: number }) {
  const { lang, t } = usePartner();
  const f = t.forecast;
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: Key; desc: boolean }>({ key: "risk", desc: true });
  const shown = useMemo(() => {
    const nq = norm(q.trim());
    const hit = nq ? rows.filter((r) => norm(`${r.name} ${r.group}`).includes(nq)) : rows;
    const val = (r: ForecastRow) => (sort.key === "order" ? r.order : sort.key === "outlook" ? outlookRatio(r) : (r.probability ?? -1));
    return [...hit].sort((a, b) => (sort.desc ? val(b) - val(a) : val(a) - val(b)) || a.order - b.order);
  }, [rows, q, sort]);

  const head = (key: Key | null, label: string, className?: string) => (
    <th className={cn("px-3 py-2.5 font-normal", className)}>
      {key ? (
        <button
          type="button"
          onClick={() => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== "order" }))}
          className={cn("inline-flex items-center gap-1 transition hover:text-text", sort.key === key && "text-text")}
        >
          {label}
          {sort.key === key ? (sort.desc ? <ArrowDown className="size-3.5" /> : <ArrowUp className="size-3.5" />) : <ArrowUpDown className="size-3 opacity-40" />}
        </button>
      ) : (
        label
      )}
    </th>
  );
  const extreme = (r: ForecastRow, className?: string) => (
    <ExtremeBadge on={r.extremeAlarm} probability={r.extreme} label={t.model.extremeShort} hint={t.model.extremeHint.replace("{at}", fmt((alarmAt ?? 0.3) * 100, lang))} lang={lang} className={className} />
  );
  const expected = (r: ForecastRow) =>
    r.expected7 == null ? (
      <span className="text-faint">–</span>
    ) : (
      <>
        <span className="tabular">{fmt(r.expected7, lang, 1)}</span>
        {r.normal7 != null && <span className="ml-1.5 text-[12px] text-faint tabular">{f.vsNormal.replace("{n}", fmt(r.normal7, lang, 1))}</span>}
      </>
    );

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <label className="relative w-full max-w-[360px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t.regions.search}
            className="w-full rounded-lg border border-line-strong bg-bg-elev py-2 pl-9 pr-3 text-[14px] outline-none focus:border-ember-400"
          />
        </label>
      </div>

      {/* phones: one unit per row, sorted from a menu */}
      <div className="md:hidden">
        <label className="mb-2 flex items-center gap-2 text-[13px] text-faint">
          {f.sort}
          <Select
            value={`${sort.key}:${sort.desc ? "d" : "a"}`}
            onChange={(e) => {
              const [key, dir] = e.target.value.split(":");
              setSort({ key: key as Key, desc: dir === "d" });
            }}
            wrapperClassName="flex-1"
          >
            <option value="risk:d">{f.byRisk}</option>
            {orderLabel && <option value="order:a">{orderLabel}</option>}
            <option value="outlook:d">{f.byOutlook}</option>
          </Select>
        </label>
        <ul className="divide-y divide-line/60 rounded-xl border border-line bg-panel">
          {shown.map((r) => (
            <li key={r.slug}>
              <Link href={`/region/${r.slug}`} className="block px-3.5 py-3">
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
                  <RiskBadge level={r.level} labels={t.level} />
                </span>
                <span className="mt-0.5 block truncate text-[12px] text-faint">{r.group}</span>
                {extreme(r, "mt-1.5")}
                <span className="mt-2 flex items-end justify-between gap-3 text-[13px]">
                  <span>
                    <span className="block text-[11.5px] text-faint">{f.expected}</span>
                    {expected(r)}
                  </span>
                  <DangerDays days={r.days} />
                </span>
                <span className="mt-1.5 block text-[13px]">
                  <span className="block text-[11.5px] text-faint">{f.outlook}</span>
                  <Outlook o={r.outlook} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-line md:block">
        <table className="w-full min-w-[760px] text-[13.5px]">
          <thead>
            <tr className="border-b border-line bg-panel text-left text-[12px] text-faint">
              {head("order", f.unit)}
              {head("risk", f.risk)}
              {head(null, f.expected)}
              {head(null, f.danger)}
              {head("outlook", f.outlook)}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.slug} className="border-b border-line/60 last:border-0 hover:bg-panel-hover">
                <td className="px-3 py-2">
                  <Link href={`/region/${r.slug}`} className="font-medium hover:text-[var(--accent-text)]">
                    {r.name}
                  </Link>
                  <span className="block text-[12px] text-faint">{r.group}</span>
                </td>
                <td className="px-3 py-2">
                  <RiskBadge level={r.level} labels={t.level} />
                  {r.probability != null && <span className="block text-[12px] text-faint tabular">{fmt(r.probability * 100, lang)} %</span>}
                  {extreme(r, "mt-1")}
                </td>
                <td className="px-3 py-2">{expected(r)}</td>
                <td className="px-3 py-2">
                  <DangerDays days={r.days} />
                </td>
                <td className="px-3 py-2">
                  <Outlook o={r.outlook} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-faint">{t.regions.none}</p>}
      </div>
      <p className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-faint">
        <span>{f.danger}:</span>
        {[10, 40, 60, 75, 90].map((v, i) => (
          <span key={v} className="inline-flex items-center gap-1">
            <span className="size-2 rounded-[2px]" style={{ background: dangerColor(v) }} />
            {["0–29", "30–49", "50–69", "70–84", "85–100"][i]}
          </span>
        ))}
        <span>{f.dangerHint}</span>
      </p>
    </div>
  );
}
