import Link from "next/link";
import { CurveLegend, SeasonCurve } from "@/components/partner/charts";
import { FireMap, type RegionValue } from "@/components/partner/fire-map";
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
  const values: Record<string, RegionValue> = Object.fromEntries(
    rows.map((r) => [r.group.id, { level: r.risk?.level ?? null, current: r.td?.current ?? 0, average: r.td?.average ?? 0 }]),
  );
  // a tall country (Chile) gets a tall map beside the regions; a wide one, a wide map above them
  const [[w, south], [e, north]] = p.bounds;
  const tall = north - south > 1.6 * (e - w);
  const tone = (a: number, b: number) => (a > b * 1.15 ? "up" : a < b * 0.85 ? "down" : undefined);

  const table = (
      <Card title={t.overview.table} lead={t.overview.note}>
          <div className="-mx-4 overflow-x-auto sm:-mx-5">
            <table className="w-full min-w-[640px] text-[13.5px]">
              <thead>
                <tr className="border-b border-line text-left text-[12px] text-faint">
                  <th className="px-4 py-2 font-normal sm:px-5">{t.overview.region}</th>
                  <th className="px-2 py-2 text-right font-normal">{t.overview.current}</th>
                  <th className="px-2 py-2 text-right font-normal">{t.overview.previous}</th>
                  <th className="px-2 py-2 text-right font-normal">{t.overview.average}</th>
                  <th className="px-2 py-2 text-right font-normal">{t.overview.lastWeek}</th>
                  <th className="px-4 py-2 font-normal sm:px-5">{t.overview.risk}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ group, td, risk }) => (
                  <tr key={group.id} className={`border-b border-line/60 last:border-0 hover:bg-panel-hover ${p.focus.includes(group.id) ? "bg-ember-500/[0.06]" : ""}`}>
                    <td className="px-4 py-2 sm:px-5">
                      <Link href={`/region/${group.id}`} className="hover:text-[var(--accent-text)]">
                        {group.code && <span className="mr-2 inline-block w-8 text-[11.5px] text-faint">{group.code}</span>}
                        {groupName(group, true)}
                      </Link>
                    </td>
                    <td className="px-2 py-2 text-right tabular">{fmt(td?.current, lang)}</td>
                    <td className="px-2 py-2 text-right tabular">
                      <span className="text-dim">{fmt(td?.previous, lang)}</span>{" "}
                      {td && <span className="text-[12px]">(<Delta current={td.current} base={td.previous} lang={lang} />)</span>}
                    </td>
                    <td className="px-2 py-2 text-right tabular">
                      <span className="text-dim">{fmt(td?.average, lang)}</span>{" "}
                      {td && <span className="text-[12px]">(<Delta current={td.current} base={td.average} lang={lang} />)</span>}
                    </td>
                    <td className="px-2 py-2 text-right tabular text-dim">{fmt(td?.lastWeek, lang)}</td>
                    <td className="px-4 py-2 sm:px-5">
                      <RiskBadge level={risk?.level} labels={t.level} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
  );

  return (
    <div className="space-y-6">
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

      <div className={tall ? "grid gap-6 lg:grid-cols-12" : "space-y-6"}>
        <FireMap
          dataEnd={end ?? all?.lastWeekStart ?? new Date().toISOString().slice(0, 10)}
          values={values}
          height={tall ? 860 : 640}
          className={tall ? "lg:col-span-5" : undefined}
        />
        <div className={tall ? "lg:col-span-7" : undefined}>

      {p.focus.length > 0 && (
        <div>
          <h2 className="mb-3 text-[15px] font-semibold">{t.overview.focus}</h2>
          <div className={tall ? "grid gap-4" : "grid gap-4 md:grid-cols-2"}>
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
                      <SeasonCurve current={r.curves.current} previous={r.curves.previous} average={r.curves.average} height={140} />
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
          {tall && <div className="mt-6">{table}</div>}
        </div>
      </div>

      {!tall && table}
    </div>
  );
}
