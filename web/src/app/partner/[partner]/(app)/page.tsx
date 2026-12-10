import { ArrowRight, ShieldCheck, Map as MapIcon } from "lucide-react";
import Link from "next/link";
import { CurveLegend, SeasonCurve } from "@/components/partner/charts";
import { Card, Delta, RiskBadge, Stat } from "@/components/partner/ui";
import { allGroupsWeekly, dataEnd, groupRisk, seasonCurves, seasonToDate, sumWeeks, unitsMeta } from "@/lib/partners/data";
import { fmt, fmtDate, fmtPct } from "@/lib/partners/i18n";
import { groupName } from "@/lib/partners/registry";
import { seasonLabel } from "@/lib/partners/season";
import { getT, partnerOf } from "@/lib/partners/server";
import { cn } from "@/lib/cn";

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
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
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
        <Link href="/map" className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-ember-500 px-4 py-2 text-[14px] font-medium text-white transition hover:bg-ember-400 sm:mt-1.5">
          <MapIcon className="size-4" /> {t.overview.openMap}
        </Link>
      </div>

      {all && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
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

      {/* one 4-column grid for every row: each priority region under one figure, the
          most active list under the last two, all cards the same height */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {rows
          .filter((r) => p.focus.includes(r.group.id))
          .map((r) => (
            <Link key={r.group.id} href={`/region/${r.group.id}`} className="group flex flex-col rounded-xl border border-line bg-panel p-4 transition hover:border-line-strong">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[12px] text-faint">
                    <span className="size-1.5 rounded-full bg-ember-500" aria-hidden />
                    {r.group.code ? `${t.overview.region} ${r.group.code}` : t.overview.focus}
                  </p>
                  <p className="truncate text-[18px] font-semibold group-hover:text-[var(--accent-text)]">{groupName(r.group)}</p>
                </div>
                <RiskBadge level={r.risk?.level} labels={t.level} />
              </div>
              {r.td && (
                <dl className="mt-3 space-y-1 text-[13px]">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-dim">{t.overview.seasonToDate}</dt>
                    <dd className="font-semibold tabular">{fmt(r.td.current, lang)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-dim">{t.overview.average}</dt>
                    <dd className="font-semibold">
                      <Delta current={r.td.current} base={r.td.average} lang={lang} />
                    </dd>
                  </div>
                </dl>
              )}
              {r.curves && (
                <div className="mt-auto pt-3">
                  <SeasonCurve current={r.curves.current} previous={r.curves.previous} average={r.curves.average} height={140} />
                  <div className="mt-2">
                    <CurveLegend />
                  </div>
                </div>
              )}
            </Link>
          ))}

        <Card title={t.overview.mostActive} lead={t.overview.note} className={cn("flex flex-col md:col-span-2", p.focus.length === 0 && "lg:col-span-4")}>
          <ul className="divide-y divide-line/60">
            {active.map(({ group, td, risk }) => (
              <li key={group.id}>
                <Link href={`/region/${group.id}`} className="grid grid-cols-[1fr_auto_4rem_6.5rem] items-center gap-3 py-2.5 text-[13.5px] hover:text-[var(--accent-text)]">
                  <span className="min-w-0 truncate">{groupName(group, true)}</span>
                  <span className="text-right tabular">{fmt(td?.current, lang)}</span>
                  <span className="text-right text-[12.5px]">{td ? <Delta current={td.current} base={td.average} lang={lang} /> : "–"}</span>
                  <RiskBadge level={risk?.level} labels={t.level} className="text-[12.5px]" />
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/regions" className="mt-auto inline-flex items-center gap-1.5 pt-3 text-[13.5px] text-[var(--accent-text)] hover:underline">
            {t.overview.seeAll} <ArrowRight className="size-3.5" />
          </Link>
        </Card>
      </div>

      {p.validation && (
        <Link href="/validation" className="group flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-panel px-4 py-3.5 transition hover:border-line-strong">
          <ShieldCheck className="size-5 shrink-0 text-[var(--accent-text)]" />
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-medium">{t.validation.card}</span>
            <span className="block text-[13px] text-dim">
              {t.validation.cardText
                .replace("{pct}", String(Math.round(p.validation.viirs.area_weighted_rate * 100)))
                .replace("{big}", String(Math.round((p.validation.viirs_by_size.find((x) => x.size === ">1000 ha")?.rate ?? 0) * 100)))}
            </span>
            <span className="mt-0.5 block text-[12px] text-faint">{t.validation.cardDef}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[13.5px] text-[var(--accent-text)] group-hover:underline">
            {t.validation.cardLink} <ArrowRight className="size-3.5" />
          </span>
        </Link>
      )}
    </div>
  );
}
