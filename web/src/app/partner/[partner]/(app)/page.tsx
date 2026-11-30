import { ArrowRight, Map as MapIcon } from "lucide-react";
import Link from "next/link";
import { CurveLegend, SeasonCurve } from "@/components/partner/charts";
import { Card, Delta, RiskBadge, Stat } from "@/components/partner/ui";
import { allGroupsWeekly, dataEnd, groupRisk, seasonCurves, seasonToDate, sumWeeks, unitsMeta } from "@/lib/partners/data";
import { fmt, fmtDate, fmtPct } from "@/lib/partners/i18n";
import { groupName } from "@/lib/partners/registry";
import { seasonLabel } from "@/lib/partners/season";
import { getT, partnerOf } from "@/lib/partners/server";

export const dynamic = "force-dynamic";

export default async function PartnerOverview({ params }: { params: Promise<{ partner: string }> }) {
  const p = await partnerOf(params);
  const { lang, t } = await getT(p);
  const start = p.seasonStart;
  const [groups, meta, end] = await Promise.all([allGroupsWeekly(p), unitsMeta(p), dataEnd()]);
  const rows = groups.map(({ group, rows }) => ({ group, td: seasonToDate(rows, start), curves: seasonCurves(rows, start), risk: groupRisk(group, meta) }));
  const all = seasonToDate(sumWeeks(groups.map((g) => g.rows)), start);
  const season = all?.season ?? new Date().getFullYear();
  const tone = (a: number, b: number) => (a > b * 1.15 ? "up" : a < b * 0.85 ? "down" : undefined);
  const active = [...rows].sort((a, b) => (b.td?.current ?? 0) - (a.td?.current ?? 0)).slice(0, 6);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[30px] leading-tight sm:text-[36px]">
            {t.overview.title} {seasonLabel(season, start)}
          </h1>
          <p className="mt-2 max-w-[80ch] text-[14.5px] text-dim">{t.overview.lead}</p>
          {end && (
            <p className="mt-1 text-[13px] text-faint">
              {t.overview.dataThrough} {fmtDate(end, lang)}
            </p>
          )}
        </div>
        <Link href="/map" className="inline-flex items-center gap-2 rounded-lg bg-ember-500 px-4 py-2 text-[14px] font-medium text-white transition hover:bg-ember-400">
          <MapIcon className="size-4" /> {t.overview.openMap}
        </Link>
      </div>

      {all && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label={t.overview.seasonToDate} value={fmt(all.current, lang)} sub={t.units.detectionsLong} />
          <Stat
            label={t.overview.previous}
            value={fmtPct(all.previous > 0 ? (all.current / all.previous - 1) * 100 : null, lang)}
            tone={tone(all.current, all.previous)}
            sub={`${t.overview.vsPrevious} (${fmt(all.previous, lang)})`}
          />
          <Stat
            label={t.overview.average}
            value={fmtPct(all.average > 0 ? (all.current / all.average - 1) * 100 : null, lang)}
            tone={tone(all.current, all.average)}
            sub={`${t.overview.vsAverage} (${fmt(all.average, lang)})`}
          />
          <Stat label={t.overview.lastWeek} value={fmt(all.lastWeek, lang)} sub={fmtDate(all.lastWeekStart, lang)} />
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        {p.focus.length > 0 && (
          <div className="xl:col-span-8">
            <h2 className="mb-3 text-[15px] font-semibold">{t.overview.focus}</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {rows
                .filter((r) => p.focus.includes(r.group.id))
                .map((r) => (
                  <Link key={r.group.id} href={`/region/${r.group.id}`} className="group block rounded-xl border border-line bg-panel p-4 transition hover:border-line-strong">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        {r.group.code && <p className="text-[12px] text-faint">{t.overview.region} {r.group.code}</p>}
                        <p className="text-[18px] font-semibold group-hover:text-[var(--accent-text)]">{groupName(r.group)}</p>
                      </div>
                      <RiskBadge level={r.risk?.level} labels={t.level} />
                    </div>
                    {r.td && (
                      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-dim">
                        <span>
                          {t.overview.seasonToDate}: <b className="tabular text-text">{fmt(r.td.current, lang)}</b>
                        </span>
                        <span>
                          {t.overview.average}: <Delta current={r.td.current} base={r.td.average} lang={lang} />
                        </span>
                      </div>
                    )}
                    {r.curves && (
                      <div className="mt-3">
                        <SeasonCurve current={r.curves.current} previous={r.curves.previous} average={r.curves.average} height={150} />
                      </div>
                    )}
                  </Link>
                ))}
            </div>
            <div className="mt-2">
              <CurveLegend />
            </div>
          </div>
        )}

        <Card title={t.overview.mostActive} lead={t.overview.note} className={p.focus.length > 0 ? "xl:col-span-4" : "xl:col-span-12"}>
          <ul className="divide-y divide-line/60">
            {active.map(({ group, td, risk }) => (
              <li key={group.id}>
                <Link href={`/region/${group.id}`} className="flex items-center gap-3 py-2.5 text-[13.5px] hover:text-[var(--accent-text)]">
                  <span className="min-w-0 flex-1 truncate">{groupName(group, true)}</span>
                  <span className="tabular">{fmt(td?.current, lang)}</span>
                  <span className="w-14 text-right text-[12.5px]">{td ? <Delta current={td.current} base={td.average} lang={lang} /> : "–"}</span>
                  <span className="w-20">
                    <RiskBadge level={risk?.level} labels={t.level} className="text-[12.5px]" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/regions" className="mt-3 inline-flex items-center gap-1.5 text-[13.5px] text-[var(--accent-text)] hover:underline">
            {t.overview.seeAll} <ArrowRight className="size-3.5" />
          </Link>
        </Card>
      </div>
    </div>
  );
}
