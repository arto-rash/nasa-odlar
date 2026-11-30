import { Database, FileSpreadsheet, Map as MapIcon, Plug } from "lucide-react";
import type { Metadata } from "next";
import { PublicCompare, type RegionCompare } from "@/components/partner/public-compare";
import { Card } from "@/components/partner/ui";
import { UploadCompare } from "@/components/partner/upload-compare";
import { allGroupsWeekly, seasonTotals } from "@/lib/partners/data";
import { agreement, partnerSeason } from "@/lib/partners/public-stats";
import { groupName } from "@/lib/partners/registry";
import { seasonOf } from "@/lib/partners/season";
import { getT, partnerOf } from "@/lib/partners/server";
import { pick } from "@/lib/partners/types";

export const metadata: Metadata = { title: "Data" };
export const dynamic = "force-dynamic";

const ICONS = [Database, MapIcon, FileSpreadsheet, Plug];

export default async function PartnerData({ params }: { params: Promise<{ partner: string }> }) {
  const p = await partnerOf(params);
  const { lang, t } = await getT(p);
  const start = p.seasonStart;
  let compare: RegionCompare[] = [];
  if (p.publicStats) {
    const groups = await allGroupsWeekly(p);
    compare = groups.map(({ group, rows }) => {
      const current = rows.length ? seasonOf(rows[rows.length - 1].week, start) : 0;
      const totals = seasonTotals(rows, start).filter((s) => s.season >= 2001 && s.season < current);
      const a = agreement(p.id, group.id, totals);
      return {
        id: group.id,
        code: group.code ?? "",
        name: groupName(group, true),
        bars: totals.map((s) => {
          const c = partnerSeason(p.id, group.id, s.season);
          return { season: s.season, value: s.harmonized, lo: s.lo, hi: s.hi, raw: s.naive, partnerHa: c?.ha ?? null, partnerN: c?.n ?? null };
        }),
        odlar: a.odlar,
        raw: a.raw,
        n: a.n,
        first: a.first,
        last: a.last,
        topPartner: a.topPartner,
        topOdlar: a.topOdlar,
      };
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[30px] leading-tight sm:text-[36px]">{t.data.title}</h1>
        <p className="mt-2 max-w-[80ch] text-[14.5px] text-dim">{t.data.lead}</p>
      </div>

      {p.publicStats && (
        <Card title={`${pick(p.publicStats.label, lang)} vs ODLAR`} lead={`${t.data.publicLead} ${pick(p.publicStats.source, lang)}.`}>
          <PublicCompare data={compare} initial={p.focus[0]} />
        </Card>
      )}

      <Card title={t.data.uploadTitle} lead={t.data.uploadLead}>
        <UploadCompare />
      </Card>

      {p.connectors.length > 0 && (
        <Card title={t.data.connectTitle} lead={t.data.connectLead}>
          <div className="grid gap-3 sm:grid-cols-2">
            {p.connectors.map((c, i) => {
              const Icon = ICONS[i % ICONS.length];
              return (
                <div key={c.name} className="rounded-xl border border-line p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="grid size-8 place-items-center rounded-lg bg-panel-hover">
                        <Icon className="size-4 text-dim" />
                      </span>
                      <p className="font-medium">{c.name}</p>
                    </div>
                    <span className="shrink-0 text-[11.5px] text-faint">{t.data.connectStatus}</span>
                  </div>
                  <p className="mt-2 text-[13px] text-dim">{pick(c.body, lang)}</p>
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-[12.5px] text-faint">{t.data.privacy}</p>
        </Card>
      )}
    </div>
  );
}
