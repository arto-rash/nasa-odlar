import { ChileMap, type MapValue } from "@/components/conaf/chile-map";
import { CurveLegend, SeasonCurve } from "@/components/conaf/charts";
import { Card, Delta, RiskBadge, Stat } from "@/components/conaf/ui";
import { allRegionsWeekly, dataEnd, provincesMeta, regionRisk, seasonCurves, seasonToDate, sumWeeks } from "@/lib/conaf/data";
import { fmt, fmtDate, fmtPct, seasonLabel } from "@/lib/conaf/i18n";
import { FOCUS, regionName } from "@/lib/conaf/regions";
import { getT } from "@/lib/conaf/server";

export const dynamic = "force-dynamic";

export default async function ConafOverview() {
  const { lang, t } = await getT();
  const [regions, meta, end] = await Promise.all([allRegionsWeekly(), provincesMeta(), dataEnd()]);
  const rows = regions.map(({ region, rows }) => ({ region, td: seasonToDate(rows), curves: seasonCurves(rows), risk: regionRisk(region, meta) }));
  const chile = seasonToDate(sumWeeks(regions.map((r) => r.rows)));
  const season = chile?.season ?? new Date().getFullYear();
  const values: Record<string, MapValue> = Object.fromEntries(
    rows.map((r) => [r.region.id, { name: regionName(r.region), level: r.risk?.level ?? null, probability: r.risk?.probability ?? null, current: r.td?.current ?? 0, average: r.td?.average ?? 0 }]),
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[30px] leading-tight sm:text-[36px]">
          {t.overview.title} {seasonLabel(season)}
        </h1>
        <p className="mt-2 max-w-[80ch] text-[14.5px] text-dim">{t.overview.lead}</p>
        {end && (
          <p className="mt-1 text-[13px] text-faint">
            {t.overview.dataThrough} {fmtDate(end, lang)}
          </p>
        )}
      </div>

      {chile && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label={t.overview.seasonToDate} value={fmt(chile.current, lang)} sub={t.units.detectionsLong} />
          <Stat
            label={t.overview.previous}
            value={fmtPct(chile.previous > 0 ? (chile.current / chile.previous - 1) * 100 : null, lang)}
            tone={chile.current > chile.previous * 1.15 ? "up" : chile.current < chile.previous * 0.85 ? "down" : undefined}
            sub={`${t.overview.vsPrevious} (${fmt(chile.previous, lang)})`}
          />
          <Stat
            label={t.overview.average}
            value={fmtPct(chile.average > 0 ? (chile.current / chile.average - 1) * 100 : null, lang)}
            tone={chile.current > chile.average * 1.15 ? "up" : chile.current < chile.average * 0.85 ? "down" : undefined}
            sub={`${t.overview.vsAverage} (${fmt(chile.average, lang)})`}
          />
          <Stat label={t.overview.lastWeek} value={fmt(chile.lastWeek, lang)} sub={fmtDate(chile.lastWeekStart, lang)} />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-4">
          <ChileMap values={values} lang={lang} />
        </Card>

        <div className="space-y-6 lg:col-span-8">
          <div>
            <h2 className="mb-3 text-[15px] font-semibold text-dim">{t.overview.focus}</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {rows
                .filter((r) => FOCUS.includes(r.region.id))
                .map((r) => (
                  <a key={r.region.id} href={`/region/${r.region.id}`} className="group block rounded-2xl border border-line bg-panel p-4 transition hover:border-line-strong">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[12px] text-faint">Región {r.region.code}</p>
                        <p className="text-[18px] font-semibold group-hover:text-ember-200">{regionName(r.region)}</p>
                      </div>
                      <RiskBadge level={r.risk?.level} lang={lang} />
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
                        <SeasonCurve current={r.curves.current} previous={r.curves.previous} average={r.curves.average} lang={lang} height={130} />
                      </div>
                    )}
                  </a>
                ))}
            </div>
            <div className="mt-2">
              <CurveLegend lang={lang} />
            </div>
          </div>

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
                  {rows.map(({ region, td, risk }) => (
                    <tr key={region.id} className={`border-b border-line/60 last:border-0 hover:bg-panel-hover ${FOCUS.includes(region.id) ? "bg-ember-900/20" : ""}`}>
                      <td className="px-4 py-2 sm:px-5">
                        <a href={`/region/${region.id}`} className="hover:text-ember-200">
                          <span className="mr-2 inline-block w-8 text-[11.5px] text-faint">{region.code}</span>
                          {regionName(region, true)}
                        </a>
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
                        <RiskBadge level={risk?.level} lang={lang} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
