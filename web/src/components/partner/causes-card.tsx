"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import type { CausePeriod } from "@/lib/partners/causes";
import { fmt } from "@/lib/partners/i18n";
import { seasonLabel } from "@/lib/partners/season";
import { usePartner } from "./context";
import { Card } from "./ui";

/** The partner's own fire statistics by cause for one region: share of fires and of
 *  area burned per cause, for the latest season, the last ten or the whole record. */
export function CausesCard({ periods, region, unit, edition }: { periods: CausePeriod[]; region: string; unit?: string; edition: string }) {
  const { partner, lang, t } = usePartner();
  const c = t.causes;
  const [i, setI] = useState(1);
  const p = periods[i];
  const label = (x: CausePeriod) =>
    x.from === x.to
      ? c.last.replace("{s}", seasonLabel(x.from - 1, partner.seasonStart))
      : c.range.replace("{a}", seasonLabel(x.from - 1, partner.seasonStart)).replace("{b}", seasonLabel(x.to - 1, partner.seasonStart));
  const top = Math.max(...p.rows.map((r) => Math.max(p.ha ? r[2] / p.ha : 0, p.fires ? r[1] / p.fires : 0)), 0.01);

  return (
    <Card title={c.title} lead={c.lead}>
      <div className="mb-4 inline-flex flex-wrap rounded-lg border border-line p-0.5 text-[13px]">
        {periods.map((x, k) => (
          <button key={k} type="button" onClick={() => setI(k)} className={cn("rounded-md px-3 py-1 transition", k === i ? "bg-panel-hover text-text" : "text-faint hover:text-text")}>
            {label(x)}
          </button>
        ))}
      </div>
      <div className="mb-2 grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-3 text-[12px] text-faint">
        <span>{c.cause}</span>
        <span className="flex justify-between">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-sm bg-ember-500" /> {c.area}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-sm bg-line-strong" /> {c.fires}
          </span>
        </span>
      </div>
      <ul className="space-y-2.5">
        {p.rows.map(([k, f, h]) => (
          <li key={k} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] items-center gap-3">
            <span className="min-w-0 text-[13px]">
              <span className="block truncate">{c.names[k] ?? k}</span>
              {k.startsWith("1.") && <span className="block text-[11.5px] text-faint">{c.group["1"]}</span>}
            </span>
            <span className="grid grid-cols-[1fr_auto] items-center gap-x-2.5 gap-y-1">
              <span className="relative block h-2 overflow-hidden rounded-sm bg-bg-sunken">
                <span className="absolute inset-y-0 left-0 rounded-sm bg-ember-500" style={{ width: `${((p.ha ? h / p.ha : 0) / top) * 100}%` }} />
              </span>
              <span className="w-[6.5rem] text-right text-[12.5px] tabular">
                {fmt(p.ha ? (h / p.ha) * 100 : 0, lang)} % <span className="text-faint">· {fmt(h, lang)} ha</span>
              </span>
              <span className="relative block h-2 overflow-hidden rounded-sm bg-bg-sunken">
                <span className="absolute inset-y-0 left-0 rounded-sm bg-line-strong" style={{ width: `${((p.fires ? f / p.fires : 0) / top) * 100}%` }} />
              </span>
              <span className="w-[6.5rem] text-right text-[12.5px] tabular text-dim">
                {fmt(p.fires ? (f / p.fires) * 100 : 0, lang)} % <span className="text-faint">· {fmt(f, lang)}</span>
              </span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[12.5px] text-dim">{c.total.replace("{f}", fmt(p.fires, lang)).replace("{h}", fmt(p.ha, lang))}</p>
      {unit && <p className="mt-1 text-[12px] text-faint">{c.unitNote.replace("{name}", region)}</p>}
      <p className="mt-1 text-[12px] text-faint">
        {c.source.replace("{edition}", new Date(`${edition}-01T12:00:00Z`).toLocaleDateString(lang === "es" ? "es-CL" : "en-GB", { month: "long", year: "numeric" }))}
      </p>
    </Card>
  );
}
