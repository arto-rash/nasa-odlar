"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { fmtFixed } from "@/lib/partners/i18n";
import { seasonLabel } from "@/lib/partners/season";
import { usePartner } from "./context";
import { SeasonBars, type SeasonBar } from "./charts";

export type RegionCompare = {
  id: string;
  code: string;
  name: string;
  bars: SeasonBar[];
  odlar: number | null;
  raw: number | null;
  n: number;
  first: number | null;
  last: number | null;
  topPartner: number[];
  topOdlar: number[];
};

export function PublicCompare({ data, initial }: { data: RegionCompare[]; initial?: string }) {
  const { partner, lang, t } = usePartner();
  const start = partner.seasonStart;
  const [id, setId] = useState(initial ?? data[0]?.id);
  const r = data.find((d) => d.id === id) ?? data[0];
  const ranked = [...data].filter((d) => d.odlar != null && d.n >= 10).sort((a, b) => (b.odlar ?? 0) - (a.odlar ?? 0));
  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="lg:col-span-8">
        <label className="mb-4 flex items-center gap-3 text-[13px] text-faint">
          {t.overview.region}
          <select
            value={r.id}
            onChange={(e) => setId(e.target.value)}
            className="rounded-lg border border-line-strong bg-bg-elev px-3 py-1.5 text-[14px] text-text outline-none focus:border-ember-400"
          >
            {data.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} · {d.name}
              </option>
            ))}
          </select>
        </label>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[15px] font-semibold">
            {r.code ? `${r.code} · ` : ""}{r.name}
          </p>
          <span className="inline-flex items-center gap-3 text-[12.5px] text-faint">
            <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[var(--harmonized)]" />ODLAR ({t.units.detections})</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[var(--viirs)]" />{partner.org} (ha)</span>
          </span>
        </div>
        <SeasonBars data={r.bars} height={280} showRaw />
        <p className="mt-2 text-[12px] text-faint">— — {t.region.raw}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-line px-3.5 py-3">
            <p className="text-[12px] text-faint">{t.data.agreement}</p>
            <p className="mt-1 font-display text-[24px] tabular">{fmtFixed(r.odlar, lang)}</p>
            <p className="text-[12.5px] text-dim">
              {t.data.agreementRaw}: {fmtFixed(r.raw, lang)}
            </p>
          </div>
          <div className="rounded-xl border border-line px-3.5 py-3 sm:col-span-2">
            <p className="text-[12px] text-faint">{t.data.topSeasons}</p>
            <p className="mt-1 text-[13px] text-dim">
              {t.data.byPartner}: {r.topPartner.map((s) => <span key={s} className={cn("mr-1.5 tabular", r.topOdlar.includes(s) && "text-text")}>{seasonLabel(s, start)}</span>)}
            </p>
            <p className="mt-1 text-[13px] text-dim">
              {t.data.byOdlar}: {r.topOdlar.map((s) => <span key={s} className={cn("mr-1.5 tabular", r.topPartner.includes(s) && "text-text")}>{seasonLabel(s, start)}</span>)}
            </p>
            <p className="mt-1 text-[12px] text-faint">
              {r.n} {t.data.seasonsCompared}
              {r.first != null && ` (${seasonLabel(r.first, start)} – ${seasonLabel(r.last!, start)})`}
            </p>
          </div>
        </div>
      </div>
      <div className="lg:col-span-4">
        <p className="mb-2 text-[13px] text-faint">{t.data.agreement}</p>
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-line text-left text-[12px] text-faint">
              <th className="py-1.5 font-normal">{t.overview.region}</th>
              <th className="py-1.5 text-right font-normal">ODLAR</th>
              <th className="py-1.5 text-right font-normal">{t.data.raw}</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((d) => (
              <tr key={d.id} className={cn("cursor-pointer border-b border-line/60 last:border-0 hover:bg-panel-hover", d.id === r.id && "bg-panel-hover")} onClick={() => setId(d.id)}>
                <td className="py-1.5">{d.name}</td>
                <td className="py-1.5 text-right tabular">{fmtFixed(d.odlar, lang)}</td>
                <td className="py-1.5 text-right tabular text-faint">{fmtFixed(d.raw, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-[12px] text-faint">
          {t.data.agreementScale}
        </p>
      </div>
    </div>
  );
}
