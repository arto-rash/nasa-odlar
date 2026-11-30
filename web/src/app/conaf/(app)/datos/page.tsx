import { Database, FileSpreadsheet, Map as MapIcon, Plug } from "lucide-react";
import type { Metadata } from "next";
import { PublicCompare, type RegionCompare } from "@/components/conaf/public-compare";
import { Card } from "@/components/conaf/ui";
import { UploadCompare } from "@/components/conaf/upload-compare";
import { allRegionsWeekly, seasonTotals } from "@/lib/conaf/data";
import { agreement, conafSeason } from "@/lib/conaf/public-stats";
import { regionName } from "@/lib/conaf/regions";
import { seasonOf } from "@/lib/conaf/season";
import { getT } from "@/lib/conaf/server";

export const metadata: Metadata = { title: "Sus datos" };
export const dynamic = "force-dynamic";

const ICONS = [Database, MapIcon, FileSpreadsheet, Plug];

export default async function ConafData() {
  const { lang, t } = await getT();
  const regions = await allRegionsWeekly();
  const data: RegionCompare[] = regions.map(({ region, rows }) => {
    const current = rows.length ? seasonOf(rows[rows.length - 1].week) : 0;
    const totals = seasonTotals(rows).filter((s) => s.season >= 2001 && s.season < current);
    const a = agreement(region.id, totals);
    return {
      id: region.id,
      code: region.code,
      name: regionName(region, true),
      bars: totals.map((s) => {
        const c = conafSeason(region.id, s.season);
        return { season: s.season, value: s.harmonized, lo: s.lo, hi: s.hi, raw: s.naive, conafHa: c?.ha ?? null, conafN: c?.n ?? null };
      }),
      odlar: a.odlar,
      raw: a.raw,
      n: a.n,
      first: a.first,
      last: a.last,
      topConaf: a.topConaf,
      topOdlar: a.topOdlar,
    };
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[30px] leading-tight sm:text-[36px]">{t.data.title}</h1>
        <p className="mt-2 max-w-[80ch] text-[14.5px] text-dim">{t.data.lead}</p>
      </div>

      <Card title={t.data.publicTitle} lead={t.data.publicLead}>
        <PublicCompare data={data} lang={lang} />
      </Card>

      <Card title={t.data.uploadTitle} lead={t.data.uploadLead}>
        <UploadCompare lang={lang} />
      </Card>

      <Card title={t.data.connectTitle} lead={t.data.connectLead}>
        <div className="grid gap-3 sm:grid-cols-2">
          {t.data.connectors.map((c, i) => {
            const Icon = ICONS[i];
            return (
              <div key={c.name} className="rounded-xl border border-line p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-8 place-items-center rounded-lg bg-panel-hover">
                      <Icon className="size-4 text-dim" />
                    </span>
                    <p className="font-medium">{c.name}</p>
                  </div>
                  <span className="shrink-0 rounded-full border border-line-strong px-2 py-0.5 text-[11.5px] text-faint">{t.data.connectStatus}</span>
                </div>
                <p className="mt-2 text-[13px] text-dim">{c.body}</p>
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-[12.5px] text-faint">{t.data.privacy}</p>
      </Card>
    </div>
  );
}
