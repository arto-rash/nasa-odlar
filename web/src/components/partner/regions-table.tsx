"use client";

import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { fmt, fmtPct } from "@/lib/partners/i18n";
import type { RiskLevel } from "@/lib/types";
import { usePartner } from "./context";
import { RiskBadge } from "./ui";

export type RegionRow = {
  id: string;
  code: string;
  codeSort: number;
  name: string;
  units: string[];
  order: number;
  current: number;
  average: number;
  probability: number | null;
  level: RiskLevel | null;
  focus: boolean;
};

type Key = "order" | "code" | "name" | "current" | "ratio" | "risk";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const ratio = (r: RegionRow) => (r.average > 0 ? r.current / r.average - 1 : r.current > 0 ? Infinity : 0);

/** Every group of the partner, searchable (by group or unit name) and sortable: works the same for 16 or 81. */
export function RegionsTable({ rows, orderLabel }: { rows: RegionRow[]; orderLabel: string | null }) {
  const { lang, t } = usePartner();
  const [q, setQ] = useState("");
  // by the partner's own codes when it has them (I, II, III … for Chile), otherwise by name
  const [sort, setSort] = useState<{ key: Key; desc: boolean }>(() => ({ key: rows.some((r) => r.code) ? "code" : "name", desc: false }));
  const shown = useMemo(() => {
    const nq = norm(q.trim());
    const hit = nq ? rows.filter((r) => norm(`${r.name} ${r.code} ${r.units.join(" ")}`).includes(nq)) : rows;
    const val = (r: RegionRow): number | string =>
      sort.key === "order" ? r.order : sort.key === "code" ? r.codeSort : sort.key === "name" ? norm(r.name) : sort.key === "current" ? r.current : sort.key === "ratio" ? ratio(r) : (r.probability ?? -1);
    return [...hit].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      const c = typeof x === "string" ? x.localeCompare(y as string) : (x as number) - (y as number);
      return sort.desc ? -c : c;
    });
  }, [rows, q, sort]);

  const head = (key: Key, label: string, right = false) => (
    <th className={cn("px-3 py-2.5 font-normal", right && "text-right")}>
      <button
        type="button"
        onClick={() => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key === "current" || key === "ratio" || key === "risk" }))}
        className={cn("inline-flex items-center gap-1 transition hover:text-text", sort.key === key && "text-text")}
      >
        {label}
        {sort.key === key ? (sort.desc ? <ArrowDown className="size-3.5" /> : <ArrowUp className="size-3.5" />) : <ArrowUpDown className="size-3 opacity-40" />}
      </button>
    </th>
  );

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <label className="relative w-full max-w-[360px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t.regions.search}
            className="w-full rounded-lg border border-line-strong bg-bg-elev py-2 pl-9 pr-3 text-[14px] outline-none focus:border-ember-400"
          />
        </label>
        {orderLabel && (
          <button
            type="button"
            onClick={() => setSort({ key: "order", desc: false })}
            className={cn("hidden rounded-lg border px-3 py-1.5 text-[13px] transition sm:block", sort.key === "order" ? "border-ember-500 bg-ember-500/[0.07] text-text" : "border-line text-dim hover:text-text")}
          >
            {orderLabel}
          </button>
        )}
        <p className="ml-auto text-[12.5px] text-faint">{t.regions.count.replace("{n}", String(shown.length)).replace("{total}", String(rows.length))}</p>
      </div>
      {/* phones: a list, one region per row, sorted from a menu (no columns to click) */}
      <div className="sm:hidden">
        <label className="mb-2 flex items-center gap-2 text-[13px] text-faint">
          {t.regions.sort}
          <select
            value={`${sort.key}:${sort.desc ? "d" : "a"}`}
            onChange={(e) => {
              const [key, dir] = e.target.value.split(":");
              setSort({ key: key as Key, desc: dir === "d" });
            }}
            className="flex-1 rounded-lg border border-line-strong bg-bg-elev px-2.5 py-1.5 text-[14px] text-text"
          >
            {rows.some((r) => r.code) && <option value="code:a">{t.regions.code}</option>}
            {orderLabel && <option value="order:a">{orderLabel}</option>}
            <option value="name:a">{t.regions.name}</option>
            <option value="current:d">{t.regions.current}</option>
            <option value="ratio:d">{t.regions.vsAverage}</option>
            <option value="risk:d">{t.regions.risk}</option>
          </select>
        </label>
        <ul className="divide-y divide-line/60 rounded-xl border border-line bg-panel">
          {shown.map((r) => (
            <li key={r.id}>
              <Link href={`/region/${r.id}`} className={cn("block px-3.5 py-3", r.focus && "bg-ember-500/[0.06]")}>
                <span className="flex items-baseline gap-2">
                  {r.code && <span className="w-8 shrink-0 text-[12px] tabular text-faint">{r.code}</span>}
                  <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
                  {r.focus && <span className="size-1.5 shrink-0 self-center rounded-full bg-ember-500" aria-hidden />}
                </span>
                <span className={cn("mt-1 flex items-center gap-3 text-[13px]", r.code && "pl-10")}>
                  <span className="tabular">{fmt(r.current, lang)}</span>
                  <span className={cn("tabular", ratio(r) > 0.15 ? "text-[var(--accent-text)]" : ratio(r) < -0.15 ? "text-[var(--risk-low)]" : "text-dim")}>
                    {r.average > 0 ? fmtPct((r.current / r.average - 1) * 100, lang) : "–"}
                  </span>
                  <RiskBadge level={r.level} labels={t.level} className="ml-auto" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
        {shown.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-faint">{t.regions.none}</p>}
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-line sm:block">
        <table className="w-full min-w-[640px] text-[13.5px]">
          <thead>
            <tr className="border-b border-line bg-panel text-left text-[12px] text-faint">
              {rows.some((r) => r.code) && head("code", t.regions.code)}
              {head("name", t.regions.name)}
              {head("current", t.regions.current, true)}
              {head("ratio", t.regions.vsAverage, true)}
              {head("risk", t.regions.risk)}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className={cn("border-b border-line/60 last:border-0 hover:bg-panel-hover", r.focus && "bg-ember-500/[0.06]")}>
                {rows.some((x) => x.code) && <td className="w-16 px-3 py-2 text-[12px] tabular text-faint">{r.code}</td>}
                <td className="px-3 py-2">
                  <Link href={`/region/${r.id}`} className="font-medium hover:text-[var(--accent-text)]">
                    {r.name}
                  </Link>
                  {r.focus && <span className="ml-2 inline-block size-1.5 rounded-full bg-ember-500 align-middle" aria-hidden />}
                </td>
                <td className="px-3 py-2 text-right tabular">{fmt(r.current, lang)}</td>
                <td className={cn("px-3 py-2 text-right tabular", ratio(r) > 0.15 ? "text-[var(--accent-text)]" : ratio(r) < -0.15 ? "text-[var(--risk-low)]" : "text-dim")}>
                  {r.average > 0 ? fmtPct((r.current / r.average - 1) * 100, lang) : "–"}
                </td>
                <td className="px-3 py-2">
                  <RiskBadge level={r.level} labels={t.level} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-faint">{t.regions.none}</p>}
      </div>
    </div>
  );
}
