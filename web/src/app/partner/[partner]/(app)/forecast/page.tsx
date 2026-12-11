import { ForecastTable, type ForecastRow } from "@/components/partner/forecast-table";
import { Card } from "@/components/partner/ui";
import { allForecasts, modelRisk } from "@/lib/partners/data";
import { ModelReliability } from "@/components/partner/model-reliability";
import { fmtDate } from "@/lib/partners/i18n";
import { groupName } from "@/lib/partners/registry";
import { getT, partnerOf, navMetadata } from "@/lib/partners/server";
import { pick } from "@/lib/partners/types";

export const generateMetadata = navMetadata("forecast");
export const dynamic = "force-dynamic";

const median = (v: (number | null | undefined)[]) => {
  const x = v.filter((n): n is number => n != null).sort((a, b) => a - b);
  return x.length ? x[Math.floor(x.length / 2)] : null;
};
const per100 = (v: number | null) => (v == null ? "–" : String(Math.round(v * 100)));

/** Every province's next 7 days and 13 weeks, with how the forecast scored on past seasons. */
export default async function PartnerForecast({ params }: { params: Promise<{ partner: string }> }) {
  const p = await partnerOf(params);
  const { lang, t } = await getT(p);
  const f = t.forecast;
  const [all, model] = await Promise.all([allForecasts(p), modelRisk(p)]);
  const by = new Map(all.map((x) => [x.slug, x.f]));
  let order = 0;
  const rows: ForecastRow[] = p.groups.flatMap((g) =>
    g.units.map((u) => {
      const x = by.get(u.slug);
      return {
        slug: u.slug,
        name: u.name,
        group: g.code ? `${g.code} · ${groupName(g)}` : groupName(g),
        order: order++,
        probability: x?.week.probability ?? null,
        level: x?.week.level ?? null,
        expected7: x?.week.expected7 ?? null,
        normal7: x?.week.normal7 ?? null,
        extreme: x?.week.extreme ?? null,
        extremeAlarm: x?.week.extremeAlarm ?? false,
        days: (x?.days ?? []).slice(0, 7).map((d) => [d.date, d.danger] as [string, number]),
        outlook: x ? { q10: x.outlook.q10, q50: x.outlook.q50, q90: x.outlook.q90, normal: x.outlook.normal, signal: x.outlook.signal } : null,
      };
    }),
  );
  const fs = all.map((x) => x.f).filter((x) => x != null);
  const asOf = fs.map((x) => x.as_of).sort().at(-1);
  const r = {
    years: median(fs.map((x) => x.reliability.test_years)) ?? 6,
    auc: median(fs.map((x) => x.reliability.week_auc)),
    aucBase: median(fs.map((x) => x.reliability.week_auc_season)),
    cov: median(fs.map((x) => x.reliability.outlook_coverage80)),
    covBase: median(fs.map((x) => x.reliability.outlook_coverage80_season)),
  };
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[30px] leading-tight sm:text-[36px]">{t.nav.forecast}</h1>
        <p className="mt-2 max-w-[80ch] text-[14.5px] text-dim">{f.lead}</p>
        <p className="mt-1.5 max-w-[80ch] text-[12.5px] text-faint">{t.overview.riskHint}</p>
        {asOf && <p className="mt-2 text-[12.5px] text-faint">{f.asOf.replace("{date}", fmtDate(asOf, lang))}</p>}
      </div>
      <ForecastTable rows={rows} orderLabel={p.orderLabel ? pick(p.orderLabel, lang) : null} alarmAt={model?.extreme_alarm_at} />
      {model?.model.validation ? (
        <ModelReliability model={model} />
      ) : (
      <Card className="p-5">
        <h2 className="text-[15px] font-medium">{f.reliability}</h2>
        <ul className="mt-2.5 space-y-2 text-[13.5px] text-dim">
          <li>{f.r7.replace("{years}", String(r.years)).replace("{auc}", per100(r.auc)).replace("{base}", per100(r.aucBase))}</li>
          <li>{f.r13.replace("{cov}", per100(r.cov)).replace("{base}", per100(r.covBase))}</li>
        </ul>
        <p className="mt-3 text-[12.5px] text-faint">
          {f.rNote.replace("{n}", String(fs.length))} {f.use}
        </p>
      </Card>
      )}
    </div>
  );
}
